"""Shared Gemini embedding configuration for indexing and live queries."""
import os
import math

import httpx
from fastapi import HTTPException
from backend.passages import GEMINI_COLLECTION


def provider():
    value = os.getenv("EMBEDDING_PROVIDER", "ollama").strip().lower()
    if value not in {"ollama", "gemini"}:
        raise HTTPException(503, "Set EMBEDDING_PROVIDER to ollama or gemini.")
    return value


def signature():
    return {
        "embedding_provider": "gemini",
        "embedding_model": os.getenv("GEMINI_EMBEDDING_MODEL", "gemini-embedding-001"),
        "embedding_dimensions": int(os.getenv("GEMINI_EMBEDDING_DIMENSIONS", "768")),
    }


def collection_name():
    return GEMINI_COLLECTION if provider() == "gemini" else "course_chunks"


def embed(client, text, task):
    return embed_many(client, [text], task, batch=False)[0]


def embed_many(client, texts, task="RETRIEVAL_DOCUMENT", batch=True):
    config = signature()
    key = os.getenv("GEMINI_API_KEY", "").strip()
    if not key:
        raise HTTPException(503, "Set GEMINI_API_KEY to use Gemini embeddings.")
    request = lambda text: {"model": f'models/{config["embedding_model"]}',
                            "content": {"parts": [{"text": text}]}, "taskType": task,
                            "outputDimensionality": config["embedding_dimensions"]}
    method = "batchEmbedContents" if batch else "embedContent"
    payload = {"requests": [request(text) for text in texts]} if batch else request(texts[0])
    try:
        response = client.post(
            f'https://generativelanguage.googleapis.com/v1beta/models/{config["embedding_model"]}:{method}',
            headers={"x-goog-api-key": key},
            json=payload,
        )
        if response.status_code == 429:
            delay = response.headers.get("retry-after", "60")
            daily = False
            try:
                for detail in response.json().get("error", {}).get("details", []):
                    if "retryDelay" in detail:
                        delay = detail["retryDelay"].rstrip("s")
                    daily = daily or any("perday" in v.get("quotaId", "").lower() for v in detail.get("violations", []))
                delay = str(max(1, float(delay)))
            except (ValueError, TypeError, AttributeError):
                delay = "60"
            raise HTTPException(429, "Gemini embedding quota reached. Please try again later.", headers={"Retry-After": delay, "X-Quota-Daily": str(daily).lower()})
        if response.status_code >= 500:
            raise HTTPException(503, "Gemini embeddings temporarily unavailable.", headers={"Retry-After": "30"})
        if response.status_code >= 400:
            raise HTTPException(503, "Gemini embeddings unavailable. Check the model, key and API access.")
        data = response.json()
        items = data["embeddings"] if batch else [data["embedding"]]
        vectors = [item["values"] for item in items]
        if len(vectors) != len(texts) or any(len(v) != config["embedding_dimensions"] or not all(math.isfinite(x) for x in v) for v in vectors):
            raise ValueError("Invalid embedding")
        return vectors
    except httpx.TimeoutException as exc:
        raise HTTPException(504, "Gemini embeddings took too long. Please retry.") from exc
    except (httpx.HTTPError, KeyError, ValueError, TypeError) as exc:
        raise HTTPException(503, "Could not obtain a Gemini embedding. Please retry.") from exc
