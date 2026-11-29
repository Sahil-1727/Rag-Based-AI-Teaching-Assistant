"""API regression checks; no live model, network, or real database required."""

import os
import unittest
from unittest.mock import MagicMock, patch

import httpx
from fastapi.testclient import TestClient

from backend import app as server

CHUNKS = [
    {"number": "3", "title": "HTML Structure", "start": 60, "end": 80, "text": "Use an html element."},
    {"number": "3", "title": "HTML Structure", "start": 90, "end": 110, "text": "The body holds content."},
]


class WebTests(unittest.TestCase):
    def test_gemini_embedding_payload_and_quota_handling(self):
        with patch.dict(os.environ, {"GEMINI_API_KEY": "synthetic", "GEMINI_EMBEDDING_DIMENSIONS": "2"}):
            client = MagicMock()
            client.post.return_value = MagicMock(status_code=200, json=lambda: {"embedding": {"values": [0.1, 0.2]}})
            vector = server.embeddings.embed(client, "HTML", "RETRIEVAL_QUERY")
            self.assertEqual(vector, [0.1, 0.2])
            self.assertEqual(client.post.call_args.kwargs["json"]["taskType"], "RETRIEVAL_QUERY")
            self.assertEqual(client.post.call_args.kwargs["json"]["outputDimensionality"], 2)
            client.post.return_value.status_code = 429
            with self.assertRaises(server.HTTPException) as raised:
                server.embeddings.embed(client, "HTML", "RETRIEVAL_DOCUMENT")
            self.assertEqual(raised.exception.status_code, 429)

    @patch.object(server, "collection")
    def test_gemini_queries_do_not_call_ollama(self, get_collection):
        get_collection.return_value.count.return_value = 1
        get_collection.return_value.query.return_value = {"documents": [[CHUNKS[0]["text"]]], "metadatas": [[CHUNKS[0]]], "distances": [[0.1]]}
        with patch.dict(os.environ, {"EMBEDDING_PROVIDER": "gemini", "LLM_PROVIDER": "gemini", "GEMINI_API_KEY": "synthetic"}), patch.object(server.httpx, "Client") as http, patch.object(server.embeddings, "embed", return_value=[0.1, 0.2]) as embed, patch.object(server, "generate_answer", return_value="HTML [1]"):
            response = self.client.post("/api/ask", json={"question": "HTML?"})
            self.assertEqual(response.status_code, 200)
            embed.assert_called_once_with(http.return_value.__enter__.return_value, "HTML?", "RETRIEVAL_QUERY")
            http.return_value.__enter__.return_value.post.assert_not_called()

    def setUp(self):
        self.env = patch.dict(os.environ, {"APP_ACCESS_TOKEN": "", "LLM_PROVIDER": "ollama", "GEMINI_API_KEY": ""})
        self.env.start()
        self.client = TestClient(server.app)

    def tearDown(self):
        self.client.close()
        self.env.stop()

    @patch.object(server, "all_chunks", return_value=CHUNKS)
    def test_course_groups_chunks_and_uses_last_timestamp(self, _):
        response = self.client.get("/api/course")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["lessons"][0]["chunks"], 2)
        self.assertEqual(response.json()["lessons"][0]["duration"], 110)

    @patch.object(server, "all_chunks", return_value=CHUNKS[::-1])
    def test_transcript_is_sorted_and_missing_lesson_is_404(self, _):
        response = self.client.get("/api/lessons/3")
        self.assertEqual(response.json()["chunks"][0]["start"], 60)
        self.assertEqual(self.client.get("/api/lessons/999").status_code, 404)

    @patch.object(server, "answer_question")
    def test_empty_and_oversized_questions_never_call_model(self, answer):
        for question in ("", "   ", "x" * 2001):
            self.assertEqual(self.client.post("/api/ask", json={"question": question}).status_code, 422)
        answer.assert_not_called()

    @patch.object(server, "all_chunks", return_value=CHUNKS)
    def test_optional_access_token_protects_course_and_questions(self, _):
        with patch.dict(os.environ, {"APP_ACCESS_TOKEN": "test-only-token"}):
            self.assertEqual(self.client.get("/api/course").status_code, 401)
            self.assertEqual(self.client.post("/api/ask", json={"question": "HTML?"}).status_code, 401)
            self.assertEqual(self.client.get("/api/course", headers={"Authorization": "Bearer wrong"}).status_code, 401)
            self.assertEqual(self.client.get("/api/course", headers={"Authorization": "Bearer test-only-token"}).status_code, 200)

    @patch.object(server, "collection", side_effect=RuntimeError("missing"))
    def test_missing_index_is_an_actionable_error(self, _):
        response = self.client.post("/api/ask", json={"question": "What is HTML?"})
        self.assertEqual(response.status_code, 503)
        self.assertIn("preprocess_json.py", response.json()["detail"])

    def test_model_concurrency_limit_releases_after_request(self):
        server.model_slot.acquire()
        try:
            self.assertEqual(self.client.post("/api/ask", json={"question": "HTML?"}).status_code, 429)
        finally:
            server.model_slot.release()
        with patch.object(server, "answer_question", return_value={"answer": "Hi", "sources": []}):
            self.assertEqual(self.client.post("/api/ask", json={"question": "HTML?"}).status_code, 200)

    @patch.object(server, "collection")
    def test_answer_preserves_citations_and_lesson_filter(self, get_collection):
        index = get_collection.return_value
        index.count.return_value = 2
        index.query.return_value = {"documents": [[c["text"] for c in CHUNKS]], "metadatas": [[{k: v for k, v in c.items() if k != "text"} for c in CHUNKS]]}
        with patch.object(server.httpx, "Client") as http:
            http.return_value.__enter__.return_value.post.side_effect = [
                MagicMock(json=lambda: {"embeddings": [[0.1, 0.2]]}),
                MagicMock(json=lambda: {"response": "The body holds content. [2]"}),
            ]
            response = self.client.post("/api/ask", json={"question": "What is a body?", "lesson": "3"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["answer"], "The body holds content. [2]")
        self.assertEqual(response.json()["sources"][0]["start"], 90)
        self.assertEqual(index.query.call_args.kwargs["where"], {"number": "3"})

    @patch.object(server, "collection")
    def test_unrelated_matches_and_model_refusals_have_no_sources(self, get_collection):
        index = get_collection.return_value
        index.count.return_value = 1
        for distance, expected_generation in ((0.5, False), (0.1, True)):
            with self.subTest(distance=distance):
                index.query.return_value = {
                    "documents": [[CHUNKS[0]["text"]]],
                    "metadatas": [[CHUNKS[0]]],
                    "distances": [[distance]],
                }
                with patch.dict(os.environ, {"RAG_MAX_COSINE_DISTANCE": "0.35"}), patch.object(server.httpx, "Client") as http, patch.object(server, "generate_answer", return_value="That topic is not covered in this course.") as generate:
                    http.return_value.__enter__.return_value.post.return_value.json.return_value = {"embeddings": [[0.1, 0.2]]}
                    response = self.client.post("/api/ask", json={"question": "Where is machine learning taught?"})
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json(), {"answer": "That topic is not covered in this course.", "sources": []})
                self.assertEqual(generate.called, expected_generation)

    @patch.object(server, "collection")
    def test_model_timeout_is_a_readable_504(self, get_collection):
        get_collection.return_value.count.return_value = 2
        with patch.object(server.httpx, "Client") as http:
            http.return_value.__enter__.return_value.post.side_effect = httpx.ReadTimeout("timeout")
            response = self.client.post("/api/ask", json={"question": "HTML?"})
        self.assertEqual(response.status_code, 504)

    def test_video_metadata_builds_timestamped_original_links(self):
        chunk = server.clean_chunk(CHUNKS[0])
        self.assertEqual(chunk["youtube_id"], "BGeDBfCIqas")
        self.assertTrue(chunk["youtube_url"].endswith("&t=60s"))
        self.assertEqual(chunk["creator"], "CodeWithHarry")
        self.assertEqual(server.video_metadata("999"), {})

    def test_every_current_lesson_has_a_distinct_valid_video_id(self):
        import re

        ids = server.VIDEO_CATALOG["videos"]
        self.assertEqual(set(ids), {str(n) for n in range(1, 19)})
        self.assertEqual(len(set(ids.values())), 18)
        self.assertTrue(all(re.fullmatch(r"[a-zA-Z0-9_-]{11}", vid) for vid in ids.values()))

    @patch.object(server, "collection")
    def test_gemini_changes_only_generation_and_keeps_local_retrieval(self, get_collection):
        index = get_collection.return_value
        index.count.return_value = 2
        index.query.return_value = {"documents": [[CHUNKS[0]["text"]]], "metadatas": [[CHUNKS[0]]]}
        with patch.dict(os.environ, {"LLM_PROVIDER": "gemini", "GEMINI_API_KEY": "synthetic-test-key"}), patch.object(server.httpx, "Client") as http:
            client = http.return_value.__enter__.return_value
            client.post.side_effect = [
                MagicMock(json=lambda: {"embeddings": [[0.1, 0.2]]}),
                MagicMock(status_code=200, json=lambda: {"candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": "Internal thought", "thought": True}, {"text": "Use an HTML element. [1]"}]}}]}),
            ]
            response = self.client.post("/api/ask", json={"question": "HTML?", "lesson": "3"})
            embed_call, generate_call = client.post.call_args_list
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["answer"], "Use an HTML element. [1]")
        self.assertEqual(response.json()["sources"][0]["start"], 60)
        self.assertTrue(embed_call.args[0].endswith("/api/embed"))
        self.assertEqual(embed_call.kwargs["json"]["model"], server.EMBED_MODEL)
        self.assertEqual(index.query.call_args.kwargs["where"], {"number": "3"})
        self.assertTrue(generate_call.args[0].startswith("https://generativelanguage.googleapis.com/"))
        self.assertNotIn("synthetic-test-key", generate_call.args[0])
        self.assertEqual(generate_call.kwargs["headers"]["x-goog-api-key"], "synthetic-test-key")
        self.assertIn("Use an html element.", generate_call.kwargs["json"]["contents"][0]["parts"][0]["text"])

    @patch.object(server, "collection")
    def test_missing_gemini_key_fails_before_retrieval(self, get_collection):
        with patch.dict(os.environ, {"LLM_PROVIDER": "gemini"}):
            response = self.client.post("/api/ask", json={"question": "HTML?"})
        self.assertEqual(response.status_code, 503)
        self.assertIn("GEMINI_API_KEY", response.json()["detail"])
        get_collection.assert_not_called()

    def test_gemini_errors_never_expose_upstream_secrets(self):
        with patch.dict(os.environ, {"LLM_PROVIDER": "gemini", "GEMINI_API_KEY": "synthetic-test-key"}):
            for status, expected in ((400, 503), (403, 503), (404, 503), (429, 429)):
                with self.subTest(status=status):
                    client = MagicMock()
                    client.post.return_value.status_code = status
                    with self.assertRaises(server.HTTPException) as raised:
                        server.generate_answer(client, "question")
                    self.assertEqual(raised.exception.status_code, expected)
                    self.assertNotIn("synthetic-test-key", raised.exception.detail)

    def test_gemini_filtered_response_is_an_actionable_error(self):
        with patch.dict(os.environ, {"LLM_PROVIDER": "gemini", "GEMINI_API_KEY": "synthetic-test-key"}):
            client = MagicMock()
            client.post.return_value = MagicMock(status_code=200, json=lambda: {"promptFeedback": {"blockReason": "SAFETY"}})
            with self.assertRaises(server.HTTPException) as raised:
                server.generate_answer(client, "question")
        self.assertEqual(raised.exception.status_code, 502)

    @patch.object(server, "collection")
    def test_gemini_health_needs_only_local_embedding_model(self, get_collection):
        get_collection.return_value.count.return_value = 2
        with patch.dict(os.environ, {"LLM_PROVIDER": "gemini", "GEMINI_API_KEY": "synthetic-test-key"}), patch.object(server.httpx, "get") as get:
            get.return_value.json.return_value = {"models": [{"name": "bge-m3:latest"}]}
            response = self.client.get("/api/health")
            self.assertTrue(get.call_args.args[0].endswith("/api/tags"))
        data = response.json()
        self.assertTrue(data["ready"])
        self.assertFalse(data["generation_verified"])
        self.assertNotIn("synthetic-test-key", response.text)


if __name__ == "__main__":
    unittest.main()
