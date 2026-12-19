import sqlite3
import json
import http.client
from pathlib import Path
import re
from collections import Counter

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / 'Data' / 'rag_memory.db'

import os

OPENROUTER_API_KEY = os.getenv("OPENROUTER_API_KEY")
if not OPENROUTER_API_KEY:
    raise SystemExit("Set OPENROUTER_API_KEY in your environment.")
YOUR_SITE_URL = "http://localhost:3000" 
YOUR_APP_NAME = "My Python RAG Agent"

def normalize_text(text: str):
    return re.findall(r"[a-z0-9']+", text.lower())


def get_manual_embedding(text):
    return dict(Counter(normalize_text(text)))


def cosine_similarity(vec_a: dict, vec_b: dict) -> float:
    numerator = sum(vec_a.get(k, 0) * vec_b.get(k, 0) for k in vec_a)
    norm_a = sum(v * v for v in vec_a.values()) ** 0.5
    norm_b = sum(v * v for v in vec_b.values()) ** 0.5
    return numerator / (norm_a * norm_b) if norm_a and norm_b else 0.0


def get_latest_upload_id():
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    cursor.execute("SELECT id FROM uploads ORDER BY created_at DESC LIMIT 1")
    row = cursor.fetchone()
    conn.close()
    return row[0] if row else None


def find_best_chunks(user_query, top_k=5):
    upload_id = get_latest_upload_id()
    if upload_id is None:
        return []

    query_vector = get_manual_embedding(user_query)
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    cursor.execute("SELECT content, embedding FROM chunks WHERE upload_id = ?", (upload_id,))
    rows = cursor.fetchall()

    scored_chunks = []
    for content, embedding_json in rows:
        chunk_vector = json.loads(embedding_json)
        score = cosine_similarity(query_vector, chunk_vector)
        scored_chunks.append((score, content))

    conn.close()
    scored_chunks.sort(key=lambda item: item[0], reverse=True)
    return [content for _, content in scored_chunks[:top_k]]


def build_context(chunks):
    return "\n\n---\n\n".join(chunks)

def ask_openrouter(question, context):

    connection = http.client.HTTPSConnection("openrouter.ai")
    
    system_prompt = (
        "You are an expert assistant that reads text documents and answers questions using only the provided context. "
        "Explain the answer clearly and directly, and do not invent information. "
        "If the context does not contain the answer, say 'I don't know.'"
    )

    user_prompt = (
        "Below is relevant context from a document. "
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
    
    connection.request("POST", "/api/v1/chat/completions", payload, headers)
    response = connection.getresponse()
    result = json.loads(response.read().decode())
    
    try:
        return result['choices'][0]['message']['content']
    except KeyError:
        return f"Error: {result}"

# --- TEST THE FULL RAG SYSTEM ---
if __name__ == "__main__":
    user_q = input("Ask something about your 500-line file: ")
    
    print("Searching database...")
    top_chunks = find_best_chunks(user_q, top_k=5)
    if not top_chunks:
        answer = "I couldn't find relevant context to answer that question."
    else:
        context_chunk = build_context(top_chunks)
        print("Context sent to the model:\n")
        print(context_chunk)
        print("\nAsking OpenRouter to analyze...")
        answer = ask_openrouter(user_q, context_chunk)

    print("\n" + "="*30)
    print("FINAL ANSWER:")
    print(answer)
    print("="*30)