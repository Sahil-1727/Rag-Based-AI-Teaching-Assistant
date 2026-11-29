"""Build a separate, resumable Gemini index: python index_gemini.py."""
import argparse
import hashlib
import json
import os
import time
from pathlib import Path

from dotenv import load_dotenv
import chromadb
import httpx
from fastapi import HTTPException

from backend import embeddings
from backend.passages import GEMINI_COLLECTION, group_passages


def embed_with_retry(http, texts, sleep=time.sleep):
    for attempt in range(9):
        try:
            return embeddings.embed_many(http, texts)
        except HTTPException as exc:
            headers = exc.headers or {}
            if headers.get("X-Quota-Daily") == "true":
                raise HTTPException(429, "Daily embedding quota reached. Resume after the quota resets.") from None
            transient = exc.status_code in {429, 504} or "Retry-After" in headers
            if not transient or attempt == 8:
                raise
            delay = max(float(headers.get("Retry-After", 0)), min(120, 15 * 2 ** attempt))
            print(f"Temporary limit or upstream failure. Retrying this batch in {delay:g}s ({attempt + 1}/8).", flush=True)
            sleep(delay)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="Count passages without API calls or database writes")
    args = parser.parse_args()
    load_dotenv()
    root = Path(__file__).resolve().parent
    path = Path(os.getenv("CHROMA_PATH", str(root / "chroma_db")))
    files = sorted(Path(os.getenv("TRANSCRIPTS_PATH", str(root / "jsons"))).glob("*.json"))
    if not files:
        raise SystemExit("No transcript JSON files found. Set TRANSCRIPTS_PATH.")
    chunks = [chunk for file in files for chunk in json.loads(file.read_text())["chunks"]]
    passages = group_passages(chunks)
    print(f"Grouped {len(chunks)} snippets into {len(passages)} passages (up to 45 seconds).", flush=True)
    if args.dry_run:
        return
    config = {**embeddings.signature(), "passage_seconds": 45, "passage_version": 1}
    client = chromadb.PersistentClient(path=str(path))
    index = client.get_or_create_collection(GEMINI_COLLECTION, metadata={"hnsw:space": "cosine", **config})
    if any((index.metadata or {}).get(k) != v for k, v in config.items()):
        raise SystemExit("Existing Gemini index uses a different configuration. Choose a new CHROMA_PATH.")
    index.modify(metadata={**config, "indexing_complete": False})
    expected = set()
    existing = set(index.get(include=[])['ids'])
    pending = {}
    for chunk in passages:
        document = chunk["text"]
        metadata = {k: chunk[k] for k in ("number", "title", "start", "end")}
        identity = json.dumps({**metadata, "text": document}, sort_keys=True, ensure_ascii=False)
        chunk_id = hashlib.sha256(identity.encode()).hexdigest()
        expected.add(chunk_id)
        if chunk_id not in existing:
            pending[chunk_id] = (document, metadata)
    rows = list(pending.items())
    interval = max(0, float(os.getenv("GEMINI_INDEX_INTERVAL_SECONDS", "65")))
    print(f"Resuming: {len(expected & existing)}/{len(expected)} excerpts already indexed.", flush=True)
    with httpx.Client(timeout=60) as http:
        for offset in range(0, len(rows), 64):
            batch = rows[offset:offset + 64]
            if offset:
                time.sleep(interval)
            vectors = embed_with_retry(http, [row[1][0] for row in batch])
            index.upsert(ids=[row[0] for row in batch], documents=[row[1][0] for row in batch],
                         metadatas=[row[1][1] for row in batch], embeddings=vectors)
            print(f"Indexed {len(expected & existing) + offset + len(batch)}/{len(expected)} excerpts", flush=True)
    # Only remove outdated excerpts after every new embedding has succeeded.
    stale = existing - expected
    if stale:
        index.delete(ids=list(stale))
    index.modify(metadata={**config, "indexing_complete": True})
    print(f"Gemini index ready: {index.count()} excerpts. BGE-M3 collection preserved.")


if __name__ == "__main__":
    try:
        main()
    except HTTPException as exc:
        raise SystemExit(f"{exc.detail} Progress saved; rerun this command to resume.") from None
