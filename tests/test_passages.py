import unittest
from backend.passages import group_passages


class PassageTests(unittest.TestCase):
    def test_grouping_preserves_text_times_and_lesson_boundaries(self):
        chunks = [
            {"number": "1", "title": "HTML", "start": 20, "end": 40, "text": "second"},
            {"number": "2", "title": "CSS", "start": 0, "end": 10, "text": "other lesson"},
            {"number": "1", "title": "HTML", "start": 0, "end": 20, "text": "first"},
            {"number": "1", "title": "HTML", "start": 40, "end": 50, "text": "third"},
        ]
        result = group_passages(chunks)
        self.assertEqual(len(result), 3)
        self.assertEqual(result[0]["text"], "first second")
        self.assertEqual((result[0]["start"], result[0]["end"]), (0, 40))
        self.assertEqual(result[1]["text"], "third")
        self.assertEqual(result[2]["number"], "2")
        self.assertCountEqual(" ".join(c["text"] for c in result).split(), " ".join(c["text"] for c in chunks).split())

    def test_character_limit_splits_passages(self):
        chunks = [{"number": "1", "title": "HTML", "start": i, "end": i + 1, "text": "abc"} for i in range(3)]
        self.assertEqual(len(group_passages(chunks, max_chars=7)), 2)
