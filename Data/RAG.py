from pydoc import text
import sqlite3
import json
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / 'rag_memory.db'

# 1. THE DATABASE
def init_db():
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    # Table to store chunks
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS chunks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            content TEXT,
            embedding TEXT
        )
    ''')
    
    conn.commit()
    conn.close()
    print("Database initialized!")


# 2. THE MANUAL "AI"

VOCAB = ["data", "analysis", "ai", "python", "code", "agent", "text", "file"]
def get_manual_embedding(text):

    # clean the text: lowercase and remove punctuation
    clean_text = text.lower().replace('.', '').replace(',', '').replace('!', '').replace('?', '').replace('"', '').replace("'", "")   
    words_in_text = clean_text.split()

    vector=[]
    for word in VOCAB:
        count = words_in_text.count(word)
        vector.append(count)
    return vector

# 3. THE INGESTER: Reads your 500-line file and saves it

def get_chunks(filepath, chunk_size=5):

    # make sure the table exists
    init_db()

    # Resolve input path relative to this script so the script works from any cwd
    path = Path(filepath)
    if not path.is_absolute():
        path = BASE_DIR / filepath

    with path.open("r", encoding="utf-8") as f:
        content = f.read()

    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    def split_chunks(content, chunk_size):
        lines = content.splitlines()
        chunks = []
        for i in range(0, len(lines), chunk_size):
            chunk_lines = lines[i:i+chunk_size]
            if chunk_lines:
                chunks.append("\n".join(chunk_lines))
        return chunks

    chunks = split_chunks(content, chunk_size)

    for chunk in chunks:
        embedding_list = get_manual_embedding(chunk)
        cursor.execute(
            "INSERT INTO chunks (content, embedding) VALUES (?, ?)",
            (chunk, json.dumps(embedding_list))
        )

    conn.commit()
    conn.close()
    print(f"Success! Processed {len(chunks)} line-aware chunks into the database.")

# RUN IT
get_chunks("../test.txt")

