"""Combine transcript snippets without crossing lesson boundaries."""
from collections import defaultdict

GEMINI_COLLECTION = "course_passages_gemini_45s"


def group_passages(chunks, seconds=45, max_chars=4000):
    lessons = defaultdict(list)
    for chunk in chunks:
        if str(chunk.get("text", "")).strip():
            lessons[str(chunk["number"])].append(chunk)
    passages = []
    for number, lesson in lessons.items():
        current = None
        for chunk in sorted(lesson, key=lambda c: float(c["start"])):
            text = str(chunk["text"]).strip()
            start, end = float(chunk["start"]), float(chunk["end"])
            if current and (end - current["start"] > seconds or len(current["text"]) + 1 + len(text) > max_chars):
                passages.append(current)
                current = None
            if current is None:
                current = {"number": number, "title": str(chunk["title"]), "start": start, "end": end, "text": text}
            else:
                current["end"] = max(current["end"], end)
                current["text"] += " " + text
        if current:
            passages.append(current)
    return passages
