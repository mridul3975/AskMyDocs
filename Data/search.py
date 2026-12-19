import sqlite3
import json
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / 'Data' / 'rag_memory.db'

VOCAB = ["data", "analysis", "ai", "python", "code", "agent", "text", "file"]

def get_manual_embedding(text):
    text = text.lower().replace('.', '').replace(',', '').replace('!', '').replace('?', '').replace('"', '').replace("'", "")
    words = text.split()
    return [words.count(word) for word in VOCAB]

def calculate_score(vector1, vector2):
    score = 0
    for i in range(len(vector1)):
        score += vector1[i] * vector2[i]
        
    return score

def find_best_chunk(user_query):
    # Turn query into vector
    query_vector = get_manual_embedding(user_query)
    if sum(query_vector) == 0:
        return "I couldn't find any known keywords in your question. Try asking about data, ai, python, code, agent, text, or file."

    # Connect to the database
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    cursor.execute("SELECT content, embedding FROM chunks")
    rows = cursor.fetchall()

    best_score = -1
    best_content = "I couldn't find anything relevant information."

    # Comapre the query for every chunk in the database
    for content, embedding_json in rows:
        embedding_vector = json.loads(embedding_json)
        score = calculate_score(query_vector, embedding_vector)
        if score > best_score:
            best_score = score
            best_content = content

    conn.close()
    if best_score <= 0:
        return "I couldn't find anything relevant information. Try asking about data, ai, python, code, agent, text, or file."
    return best_content

# --- TEST IT ---
question = input("Ask a question about your file: ")
result = find_best_chunk(question)

print("\n--- AGENT'S BEST FIND ---")
print(result)