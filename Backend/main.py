from pathlib import Path

from fastapi import Depends, FastAPI, File, HTTPException, UploadFile, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from pydantic import BaseModel, EmailStr, ValidationError, constr
import sqlite3
import json
import http.client
import shutil
import os
import re
import time
import asyncio
from collections import Counter
from datetime import datetime, timedelta
from io import BytesIO
from typing import Optional

from dotenv import load_dotenv
from jose import JWTError, jwt
from passlib.hash import pbkdf2_sha256

BASE_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BASE_DIR.parent
ENV_PATH = PROJECT_ROOT / '.env'
load_dotenv(dotenv_path=ENV_PATH)

DATABASE_URL = os.getenv("DATABASE_URL")
DB_PATH = PROJECT_ROOT / 'Data' / 'rag_memory.db'
if not DATABASE_URL:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
USE_POSTGRES = bool(DATABASE_URL)


def get_db_connection():
    if USE_POSTGRES:
        import psycopg

        conn = psycopg.connect(DATABASE_URL)
        return conn

    conn = sqlite3.connect(DB_PATH, timeout=30, check_same_thread=False)
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA busy_timeout = 30000")
    return conn


def init_postgres_db():
    conn = get_db_connection()
    cursor = conn.cursor()

    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS users (
            id SERIAL PRIMARY KEY,
            email TEXT UNIQUE,
            username TEXT,
            age INTEGER,
            password_hash TEXT,
            created_at TIMESTAMPTZ DEFAULT NOW()
        )
        """
    )

    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS uploads (
            id SERIAL PRIMARY KEY,
            user_id INTEGER,
            guest_id TEXT,
            filename TEXT,
            created_at TIMESTAMPTZ DEFAULT NOW(),
            FOREIGN KEY(user_id) REFERENCES users(id)
        )
        """
    )

    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS request_limits (
            id SERIAL PRIMARY KEY,
            user_id INTEGER,
            guest_id TEXT,
            date DATE NOT NULL,
            count INTEGER NOT NULL DEFAULT 0,
            FOREIGN KEY(user_id) REFERENCES users(id)
        )
        """
    )
    cursor.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_request_limits_user_date ON request_limits(user_id, date) WHERE user_id IS NOT NULL"
    )
    cursor.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_request_limits_guest_date ON request_limits(guest_id, date) WHERE guest_id IS NOT NULL"
    )

    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS chunks (
            id SERIAL PRIMARY KEY,
            upload_id INTEGER NOT NULL,
            content TEXT NOT NULL,
            embedding TEXT NOT NULL,
            created_at TIMESTAMPTZ DEFAULT NOW(),
            FOREIGN KEY(upload_id) REFERENCES uploads(id)
        )
        """
    )

    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS messages (
            id SERIAL PRIMARY KEY,
            user_id INTEGER,
            upload_id INTEGER,
            role TEXT NOT NULL,
            text TEXT NOT NULL,
            created_at TIMESTAMPTZ DEFAULT NOW(),
            FOREIGN KEY(user_id) REFERENCES users(id),
            FOREIGN KEY(upload_id) REFERENCES uploads(id)
        )
        """
    )

    cursor.execute("CREATE INDEX IF NOT EXISTS idx_uploads_user_id ON uploads(user_id)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_uploads_guest_id ON uploads(guest_id)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_messages_user_id ON messages(user_id)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_messages_upload_id ON messages(upload_id)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_chunks_upload_id ON chunks(upload_id)")

    conn.commit()
    conn.close()

DAILY_ASK_LIMIT = 8
DAILY_ASK_LIMIT_GUEST = 8


def init_db():
    global USE_POSTGRES

    if USE_POSTGRES:
        try:
            return init_postgres_db()
        except Exception:
            USE_POSTGRES = False
            DB_PATH.parent.mkdir(parents=True, exist_ok=True)

    conn = get_db_connection()
    cursor = conn.cursor()

    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            email TEXT UNIQUE,
            username TEXT,
            age INTEGER,
            password_hash TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )
        """
    )

    cursor.execute("PRAGMA table_info(users)")
    user_columns = [row[1] for row in cursor.fetchall()]
    if 'username' not in user_columns:
        cursor.execute("ALTER TABLE users ADD COLUMN username TEXT")
    if 'age' not in user_columns:
        cursor.execute("ALTER TABLE users ADD COLUMN age INTEGER")

    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS uploads (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            guest_id TEXT,
            filename TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(user_id) REFERENCES users(id)
        )
        """
    )

    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS request_limits (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            guest_id TEXT,
            date TEXT NOT NULL,
            count INTEGER NOT NULL DEFAULT 0,
            UNIQUE(user_id, guest_id, date),
            FOREIGN KEY(user_id) REFERENCES users(id)
        )
        """
    )

    cursor.execute(
        """
        SELECT user_id, guest_id, date, SUM(count) AS total_count, MIN(rowid) AS keep_rowid
        FROM request_limits
        GROUP BY user_id, guest_id, date
        HAVING COUNT(*) > 1
        """
    )
    duplicates = cursor.fetchall()
    for user_id, guest_id, date, total_count, keep_rowid in duplicates:
        cursor.execute(
            """
            DELETE FROM request_limits
            WHERE rowid != ? AND user_id IS ? AND guest_id IS ? AND date = ?
            """,
            (keep_rowid, user_id, guest_id, date),
        )
        cursor.execute(
            "UPDATE request_limits SET count = ? WHERE rowid = ?",
            (total_count, keep_rowid),
        )

    cursor.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_request_limits_user_guest_date "
        "ON request_limits(user_id, guest_id, date)"
    )

    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS chunks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            upload_id INTEGER NOT NULL,
            content TEXT NOT NULL,
            embedding TEXT NOT NULL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(upload_id) REFERENCES uploads(id)
        )
        """
    )

    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            upload_id INTEGER,
            role TEXT NOT NULL,
            text TEXT NOT NULL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(user_id) REFERENCES users(id),
            FOREIGN KEY(upload_id) REFERENCES uploads(id)
        )
        """
    )

    cursor.execute("PRAGMA table_info(uploads)")
    upload_columns = [row[1] for row in cursor.fetchall()]
    if 'guest_id' not in upload_columns:
        cursor.execute("ALTER TABLE uploads ADD COLUMN guest_id TEXT")

    cursor.execute("PRAGMA table_info(request_limits)")
    limit_columns = [row[1] for row in cursor.fetchall()]
    if limit_columns and 'guest_id' not in limit_columns:
        cursor.execute("ALTER TABLE request_limits ADD COLUMN guest_id TEXT")

    cursor.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name='request_limits'")
    row = cursor.fetchone()
    request_limits_sql = row[0] if row else ""
    if request_limits_sql and (
        "user_id INTEGER NOT NULL" in request_limits_sql
        or "UNIQUE(user_id, date)" in request_limits_sql
        or "UNIQUE(user_id, guest_id, date)" not in request_limits_sql
    ):
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS request_limits_new (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER,
                guest_id TEXT,
                date TEXT NOT NULL,
                count INTEGER NOT NULL DEFAULT 0,
                UNIQUE(user_id, date),
                UNIQUE(guest_id, date),
                CHECK(user_id IS NOT NULL OR guest_id IS NOT NULL),
                FOREIGN KEY(user_id) REFERENCES users(id)
            )
            """
        )
        cursor.execute(
            """
            INSERT INTO request_limits_new (user_id, guest_id, date, count)
            SELECT user_id, guest_id, date, SUM(count)
            FROM request_limits
            GROUP BY user_id, guest_id, date
            """
        )
        cursor.execute("DROP TABLE request_limits")
        cursor.execute("ALTER TABLE request_limits_new RENAME TO request_limits")

    cursor.execute("CREATE INDEX IF NOT EXISTS idx_uploads_user_id ON uploads(user_id)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_uploads_guest_id ON uploads(guest_id)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_messages_user_id ON messages(user_id)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_messages_upload_id ON messages(upload_id)")

    cursor.execute("PRAGMA table_info(chunks)")
    chunk_columns = [row[1] for row in cursor.fetchall()]
    if 'upload_id' not in chunk_columns:
        cursor.execute(
            "INSERT INTO uploads (user_id, filename) VALUES (?, ?)",
            (None, 'migrated_old_chunks'),
        )
        default_upload_id = cursor.lastrowid

        cursor.execute(
            "CREATE TABLE IF NOT EXISTS chunks_new ("
            "id INTEGER PRIMARY KEY AUTOINCREMENT, "
            "upload_id INTEGER NOT NULL, "
            "content TEXT NOT NULL, "
            "embedding TEXT NOT NULL, "
            "created_at TEXT DEFAULT CURRENT_TIMESTAMP, "
            "FOREIGN KEY(upload_id) REFERENCES uploads(id)"
            ")"
        )
        cursor.execute(
            "INSERT INTO chunks_new (upload_id, content, embedding) "
            "SELECT ?, content, embedding FROM chunks",
            (default_upload_id,),
        )
        cursor.execute("DROP TABLE chunks")
        cursor.execute("ALTER TABLE chunks_new RENAME TO chunks")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_chunks_upload_id ON chunks(upload_id)")
    else:
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_chunks_upload_id ON chunks(upload_id)")

    conn.commit()
    conn.close()


app = FastAPI()

@app.on_event("startup")
async def startup_event():
    await asyncio.to_thread(init_db)

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="token")
ACCESS_TOKEN_EXPIRE_MINUTES = 60
SECRET_KEY = os.getenv("JWT_SECRET_KEY")
ALGORITHM = "HS256"

if not SECRET_KEY:
    raise SystemExit("Set JWT_SECRET_KEY in your environment or add it to .env.")


class Token(BaseModel):
    access_token: str
    token_type: str


class TokenData(BaseModel):
    email: Optional[str] = None


class UserCreate(BaseModel):
    email: EmailStr
    username: constr(min_length=3, max_length=32)
    age: int
    password: constr(min_length=8)


class LoginRequest(BaseModel):
    email: EmailStr


def verify_password(plain_password: str, hashed_password: str) -> bool:
    if not hashed_password:
        return False

    try:
        return pbkdf2_sha256.verify(plain_password, hashed_password)
    except Exception:
        return False


def get_password_hash(password: str) -> str:
    return pbkdf2_sha256.hash(password)


def get_user_by_email(email: str):
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT id, email, username, age, password_hash FROM users WHERE email = ?", (email,))
    row = cursor.fetchone()
    conn.close()
    if row is None:
        return None
    return {
        "id": row[0],
        "email": row[1],
        "username": row[2],
        "age": row[3],
        "password_hash": row[4],
    }


def authenticate_user(email: str, password: str):
    user = get_user_by_email(email)
    if not user:
        return None
    if not verify_password(password, user["password_hash"]):
        return None
    return user


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None):
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.utcnow() + expires_delta
    else:
        expire = datetime.utcnow() + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)


async def get_current_user(token: str = Depends(oauth2_scheme)):
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        email: str = payload.get("sub")
        if email is None:
            raise credentials_exception
        token_data = TokenData(email=email)
    except JWTError:
        raise credentials_exception
    user = get_user_by_email(token_data.email)
    if user is None:
        raise credentials_exception
    return user


async def get_optional_current_user(request: Request):
    authorization = request.headers.get("Authorization")
    if not authorization:
        return None
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token:
        return None

    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        email: str = payload.get("sub")
        if email is None:
            return None
        token_data = TokenData(email=email)
    except JWTError:
        return None
    return get_user_by_email(token_data.email)


OPENROUTER_API_KEY = os.getenv("OPENROUTER_API_KEY")
if not OPENROUTER_API_KEY:
    raise SystemExit("Set OPENROUTER_API_KEY in your environment or add it to .env.")
YOUR_SITE_URL = "http://localhost:3000"
YOUR_APP_NAME = "My Python RAG Agent"

@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request, exc):
    errors = exc.errors()
    detail = [
        f"{'.'.join(str(loc) for loc in err['loc'] if loc != 'body')}: {err['msg']}"
        for err in errors
    ]
    return JSONResponse(status_code=422, content={"detail": detail})

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
    allow_credentials=False,
    expose_headers=["*"],
)

@app.get("/")
async def read_root():
    return {"message": "Welcome to the RAG API! Use /upload to upload a text file and /ask to ask questions."}

def normalize_text(text: str):
    return re.findall(r"[a-z0-9']+", text.lower())


def get_manual_embedding(text: str):
    return dict(Counter(normalize_text(text)))


def cosine_similarity(vec_a: dict, vec_b: dict) -> float:
    numerator = sum(vec_a.get(k, 0) * vec_b.get(k, 0) for k in vec_a)
    norm_a = sum(v * v for v in vec_a.values()) ** 0.5
    norm_b = sum(v * v for v in vec_b.values()) ** 0.5
    return numerator / (norm_a * norm_b) if norm_a and norm_b else 0.0


def extract_text_from_bytes(filename: str, content: bytes) -> str:
    extension = Path(filename).suffix.lower()
    if extension in {'.txt', '.md', '.markdown'}:
        return content.decode('utf-8', errors='replace')

    if extension == '.pdf':
        try:
            import PyPDF2
        except ImportError:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail='Install PyPDF2 to support PDF uploads.',
            )
        reader = PyPDF2.PdfReader(BytesIO(content))
        return '\n\n'.join(page.extract_text() or '' for page in reader.pages)

    if extension == '.docx':
        try:
            import docx
        except ImportError:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail='Install python-docx to support DOCX uploads.',
            )
        document = docx.Document(BytesIO(content))
        return '\n\n'.join(paragraph.text for paragraph in document.paragraphs)

    if extension == '.rtf':
        try:
            from striprtf.striprtf import rtf_to_text
        except ImportError:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail='Install striprtf to support RTF uploads.',
            )
        return rtf_to_text(content.decode('utf-8', errors='replace'))

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail=f'Unsupported file type: {extension}. Use .txt, .md, .pdf, .docx, or .rtf',
    )

#ENDPOINTS

@app.post("/signup")
async def signup(user: UserCreate):
    existing_user = get_user_by_email(user.email)
    if existing_user:
        raise HTTPException(status_code=400, detail="Email already registered")
    hashed_password = get_password_hash(user.password)
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute(
        "INSERT INTO users (email, username, age, password_hash) VALUES (?, ?, ?, ?)",
        (user.email, user.username, user.age, hashed_password),
    )
    conn.commit()
    conn.close()
    access_token = create_access_token(data={"sub": user.email})
    return {
        "message": "User created",
        "access_token": access_token,
        "token_type": "bearer",
        "email": user.email,
    }


@app.post("/token", response_model=Token)
async def login_for_access_token(form_data: OAuth2PasswordRequestForm = Depends()):
    try:
        validated = LoginRequest(email=form_data.username)
    except ValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=exc.errors(),
        )

    user = authenticate_user(str(validated.email), form_data.password)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    access_token = create_access_token(data={"sub": user["email"]})
    return {"access_token": access_token, "token_type": "bearer"}


@app.get("/profile")
async def get_profile(current_user: dict = Depends(get_current_user)):
    return {
        "email": current_user["email"],
        "username": current_user.get("username"),
        "age": current_user.get("age"),
    }


class QuestionRequest(BaseModel):
    question: str


def get_latest_upload_id(user_id: Optional[int] = None, guest_id: Optional[str] = None):
    conn = get_db_connection()
    cursor = conn.cursor()
    if user_id is not None:
        cursor.execute(
            "SELECT id FROM uploads WHERE user_id = ? ORDER BY created_at DESC LIMIT 1",
            (user_id,),
        )
    elif guest_id:
        cursor.execute(
            "SELECT id FROM uploads WHERE guest_id = ? ORDER BY created_at DESC LIMIT 1",
            (guest_id,),
        )
    else:
        conn.close()
        return None
    row = cursor.fetchone()
    conn.close()
    return row[0] if row else None


def save_message(user_id: int, upload_id: int, role: str, text: str):
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute(
        "INSERT INTO messages (user_id, upload_id, role, text) VALUES (?, ?, ?, ?)",
        (user_id, upload_id, role, text),
    )
    conn.commit()
    conn.close()


def get_history(user_id: int):
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute(
        "SELECT id, upload_id, role, text, created_at FROM messages WHERE user_id = ? ORDER BY created_at ASC",
        (user_id,),
    )
    rows = cursor.fetchall()
    conn.close()
    return [
        {
            "id": row[0],
            "upload_id": row[1],
            "role": row[2],
            "text": row[3],
            "created_at": row[4],
        }
        for row in rows
    ]


def get_daily_ask_count(user_id: Optional[int] = None, guest_id: Optional[str] = None) -> int:
    today = datetime.utcnow().date().isoformat()
    if user_id is None and not guest_id:
        return 0

    retries = 4
    for attempt in range(retries):
        try:
            conn = get_db_connection()
            cursor = conn.cursor()
            if user_id is not None:
                cursor.execute(
                    "SELECT count FROM request_limits WHERE user_id = ? AND date = ?",
                    (user_id, today),
                )
            else:
                cursor.execute(
                    "SELECT SUM(count) FROM request_limits WHERE guest_id = ?",
                    (guest_id,),
                )
            row = cursor.fetchone()
            conn.close()
            return row[0] if row and row[0] is not None else 0
        except sqlite3.OperationalError as exc:
            conn.close()
            if "locked" in str(exc).lower() and attempt < retries - 1:
                time.sleep(0.1 * (attempt + 1))
                continue
            raise


def increment_daily_ask_count(user_id: Optional[int] = None, guest_id: Optional[str] = None):
    if user_id is None and not guest_id:
        return

    today = datetime.utcnow().date().isoformat()
    retries = 4
    for attempt in range(retries):
        try:
            conn = get_db_connection()
            conn.execute("BEGIN IMMEDIATE")
            cursor = conn.cursor()
            if user_id is not None:
                cursor.execute(
                    """
                    INSERT INTO request_limits (user_id, date, count)
                    VALUES (?, ?, 1)
                    ON CONFLICT(user_id, date)
                    DO UPDATE SET count = count + 1
                    """,
                    (user_id, today),
                )
            else:
                cursor.execute(
                    """
                    INSERT INTO request_limits (guest_id, date, count)
                    VALUES (?, ?, 1)
                    ON CONFLICT(guest_id, date)
                    DO UPDATE SET count = count + 1
                    """,
                    (guest_id, today),
                )
            conn.commit()
            conn.close()
            return
        except sqlite3.OperationalError as exc:
            conn.close()
            if "locked" in str(exc).lower() and attempt < retries - 1:
                time.sleep(0.1 * (attempt + 1))
                continue
            raise


@app.post("/upload")
async def upload_file(
    file: UploadFile = File(...),
    request_obj: Request = None,
    current_user: Optional[dict] = Depends(get_optional_current_user),
):
    try:
        raw_bytes = await file.read()
        extracted_text = extract_text_from_bytes(file.filename, raw_bytes)
        if not extracted_text.strip():
            raise HTTPException(status_code=400, detail="Uploaded file contains no readable text.")

        guest_id = None
        if request_obj:
            guest_id = request_obj.headers.get("X-Guest-Id") or request_obj.headers.get("x-guest-id")
        if current_user is None and not guest_id:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Provide a guest identifier or log in to upload files.",
            )

        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute(
            "INSERT INTO uploads (user_id, guest_id, filename) VALUES (?, ?, ?)",
            (current_user["id"] if current_user else None, guest_id, file.filename),
        )
        upload_id = cursor.lastrowid

        lines = extracted_text.splitlines(keepends=True)
        for i in range(0, len(lines), 100):
            chunk = "".join(lines[i:i+100])
            if chunk.strip():
                vector = get_manual_embedding(chunk)
                cursor.execute(
                    "INSERT INTO chunks (upload_id, content, embedding) VALUES (?, ?, ?)",
                    (upload_id, chunk, json.dumps(vector)),
                )

        conn.commit()
        conn.close()
        return {"message": f"File {file.filename} processed and ready!", "upload_id": upload_id}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Upload failed: {exc}")


@app.post("/ask")
async def ask_question(request: QuestionRequest, request_obj: Request, current_user: Optional[dict] = Depends(get_optional_current_user)):
    guest_id = request_obj.headers.get("X-Guest-Id") or request_obj.headers.get("x-guest-id")
    if current_user is None and not guest_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Provide a guest identifier or log in to ask questions.",
        )

    current_count = get_daily_ask_count(
        user_id=current_user["id"] if current_user else None,
        guest_id=guest_id,
    )
    limit = DAILY_ASK_LIMIT if current_user else DAILY_ASK_LIMIT_GUEST
    if current_count >= limit:
        return JSONResponse(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            content={
                "answer": (
                    "Ask limit reached. "
                    f"{'You can ask up to 8 questions per day.' if current_user else 'Guests may ask only 8 questions total.'}"
                )
            },
        )

    upload_id = get_latest_upload_id(
        user_id=current_user["id"] if current_user else None,
        guest_id=guest_id,
    )
    if upload_id is None:
        return {"answer": "No uploaded file found. Upload a file first."}

    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT content, embedding FROM chunks WHERE upload_id = ?", (upload_id,))
    rows = cursor.fetchall()
    conn.close()

    def find_best_chunks(query_text: str, top_k=5):
        query_vector = get_manual_embedding(query_text)
        scored_chunks = []
        for content, embedding_json in rows:
            chunk_vector = json.loads(embedding_json)
            score = cosine_similarity(query_vector, chunk_vector)
            scored_chunks.append((score, content))
        scored_chunks.sort(reverse=True, key=lambda item: item[0])
        return [chunk for _, chunk in scored_chunks[:top_k]]

    def build_context(chunks):
        return "\n\n---\n\n".join(chunks)

    increment_daily_ask_count(
        user_id=current_user["id"] if current_user else None,
        guest_id=guest_id,
    )

    chunks = find_best_chunks(request.question)
    if not chunks or not any(chunk.strip() for chunk in chunks):
        return {"answer": "No relevant text found in the uploaded file."}

    context = build_context(chunks)
    answer = await asyncio.to_thread(ask_openrouter, request.question, context)

    if current_user:
        save_message(current_user["id"], upload_id, "user", request.question)
        save_message(current_user["id"], upload_id, "assistant", answer)

    if answer.startswith("OpenRouter error"):
        return {
            "answer": (
                "The AI service is temporarily unavailable, but here is the most relevant document text:\n\n"
                f"{chunks[0][:1000]}"
            )
        }

    return {"answer": answer}


@app.get("/history")
async def get_user_history(current_user: dict = Depends(get_current_user)):
    history = get_history(current_user["id"])
    return {"history": history}


def ask_openrouter(question, context):

    connection = http.client.HTTPSConnection("openrouter.ai")
    
    system_prompt = (
        "You are an expert assistant that reads text documents and answers questions using only the provided context. "
        "Explain the answer clearly and directly, and do not invent information. "
        "If the context does not contain the answer, say 'I don't know.'"
    )

    user_prompt = (
        "Below is the relevant context extracted from a document. "
        "Use it to answer the question with a helpful explanation, not just a short quote.\n\n"
        f"Context:\n{context}\n\n"
        f"Question:\n{question}"
    )
    
    payload = json.dumps({
        "model": "openai/gpt-oss-20b:free",
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt}
        ],
        "headers": {
            "HTTP-Referer": YOUR_SITE_URL,
            "X-Title": YOUR_APP_NAME,
        }
    })
    
    headers = {
        'Authorization': f'Bearer {OPENROUTER_API_KEY}',
        'Content-Type': 'application/json'
    }

    for attempt in range(2):
        connection.request("POST", "/api/v1/chat/completions", payload, headers)
        response = connection.getresponse()
        response_text = response.read().decode()

        try:
            result = json.loads(response_text)
        except json.JSONDecodeError:
            return f"OpenRouter returned invalid JSON: {response_text}"

        if response.status == 200:
            if isinstance(result, dict):
                try:
                    return result['choices'][0]['message']['content']
                except (KeyError, IndexError, TypeError):
                    return f"OpenRouter returned an unexpected response: {json.dumps(result)}"
            return f"OpenRouter returned an unexpected response: {json.dumps(result)}"

        if response.status == 429 and attempt == 0:
            time.sleep(1)
            continue

        if isinstance(result, dict) and result.get('error'):
            error_payload = result['error']
            message = error_payload.get('message') or error_payload.get('code') or str(error_payload)
            return f"OpenRouter error {response.status}: {message}"

        return f"OpenRouter error {response.status}: {response_text}"

    return "OpenRouter error 429: Too many requests, please try again shortly."
        

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)