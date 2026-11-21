import joblib
import chromadb

df = joblib.load("embeddings.joblib")
print("Rows loaded:", len(df))

client = chromadb.PersistentClient(path="chroma_db")
collection = client.get_or_create_collection(
    name="course_chunks",
    metadata={"hnsw:space": "cosine"},
)

batch_size = 500
for i in range(0, len(df), batch_size):
    batch = df.iloc[i:i + batch_size]
    collection.upsert(
        ids=[str(x) for x in batch["chunk_id"]],
        embeddings=batch["embedding"].tolist(),
        documents=batch["text"].tolist(),
        metadatas=batch[["title", "number", "start", "end"]].to_dict(orient="records"),
    )

print("Stored chunks:", collection.count())