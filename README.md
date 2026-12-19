# agentic-rag-project

Upload a document, then ask questions about it. The app finds the passages that best match the question and has an LLM answer from those passages only. It says "I don't know" when they don't cover the question.

**Live demo:** https://agentic-rag-project.vercel.app

I built the retrieval myself instead of using LangChain or a vector database, to learn how each step works.

## How it works

1. **Upload:** `POST /upload` takes `.txt`, `.md`, `.pdf`, `.docx` or `.rtf` and pulls out the text in memory. It splits the text into 100-line chunks and stores each chunk with a vector.
2. **Vectors:** each chunk becomes a word-count vector (how often each word appears). This is a bag-of-words model, not a neural embedding model.
3. **Retrieval:** `POST /ask` turns the question into the same kind of vector, scores every chunk of your latest upload by cosine similarity and keeps the top 5.
4. **Answer:** those 5 chunks go to `gpt-oss-20b` through OpenRouter with a strict prompt: answer only from this context. If the model call fails, the API returns the best-matching passage instead of an error.
5. **Accounts and guests:** sign up with a hashed password and a JWT, or try it as a guest. Guests get a random ID kept in the browser. Each person only searches their own uploads. Signed-in users get 8 questions a day; guests get 8 in total.
6. **History:** signed-in users' questions and answers are saved and shown on their profile (`GET /history`, `GET /profile`).

## Stack

| Layer | Tech |
|---|---|
| API | FastAPI, Uvicorn, python-jose (JWT), passlib; PyPDF2, python-docx and striprtf to read files |
| Database | SQLite (users, uploads, chunks, messages, daily limits) |
| LLM | `openai/gpt-oss-20b` via OpenRouter |
| Frontend | React, TypeScript, Vite, Tailwind CSS |
| Deploy | Vercel (frontend), Render (API, see `render.yaml`) |

`Data/` holds the first command-line version (the same retrieval in a script), kept as the starting point.

## Run it locally

```bash
pip install -r requirements.txt
cp .env.example .env        # OPENROUTER_API_KEY, JWT_SECRET_KEY; leave DATABASE_URL empty for SQLite
uvicorn Backend.main:app --reload

npm install && npm run dev
```

## Known limits and next steps

- Word counts miss synonyms ("car" vs "vehicle"). Next: real embeddings stored in pgvector.
- Every chunk is scored in Python on each question. pgvector would move that search into the database.
- The queries are written for SQLite. Moving them to Postgres is the step before pgvector.
