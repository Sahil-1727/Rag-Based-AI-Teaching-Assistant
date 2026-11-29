import unittest
from unittest.mock import MagicMock, patch
from fastapi import HTTPException
from index_gemini import embed_with_retry


class RetryTests(unittest.TestCase):
    def test_temporary_quota_retries_same_batch_with_server_delay(self):
        texts = ["HTML", "CSS"]
        sleep = MagicMock()
        with patch("index_gemini.embeddings.embed_many", side_effect=[HTTPException(429, "quota", headers={"Retry-After": "45"}), [[1], [2]]]) as embed:
            self.assertEqual(embed_with_retry(None, texts, sleep), [[1], [2]])
        sleep.assert_called_once_with(45)
        self.assertEqual(embed.call_count, 2)
        self.assertEqual(embed.call_args.args, (None, texts))

    def test_daily_quota_and_invalid_credentials_do_not_retry(self):
        for error in (HTTPException(429, "quota", headers={"X-Quota-Daily": "true"}), HTTPException(503, "bad key")):
            sleep = MagicMock()
            with patch("index_gemini.embeddings.embed_many", side_effect=error), self.assertRaises(HTTPException):
                embed_with_retry(None, ["HTML"], sleep)
            sleep.assert_not_called()
