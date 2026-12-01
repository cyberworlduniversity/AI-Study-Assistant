from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import ingest_dataset  # noqa: E402
import validate_dataset  # noqa: E402


class RepositoryDatasetTests(unittest.TestCase):
    def test_current_actual_counts_are_reproducible(self):
        stats = validate_dataset.validate()
        self.assertEqual(stats["subjectCount"], 9)
        self.assertEqual(stats["recordCount"], 29)
        self.assertEqual(stats["verifiedSourceAndLicenseCount"], 0)

    def test_every_manifest_file_count_matches(self):
        manifest = json.loads((ROOT / "data/subjects/index.json").read_text(encoding="utf-8"))
        for item in manifest:
            data = json.loads((ROOT / item["file"]).read_text(encoding="utf-8"))
            self.assertEqual(item["count"], len(data["topics"]), item["slug"])


class IngestionTests(unittest.TestCase):
    def setUp(self):
        self.record = {
            "subject": "Computer Science", "category": "Algorithms", "topic": "Binary search",
            "language": "en", "difficulty": "beginner", "definition": "Search a sorted sequence by halving the range.",
            "explanation": "Repeatedly compare the target to the middle item.",
            "source": {"title": "Example learning module", "url": "https://example.org/binary-search",
                       "attribution": "Example Author", "retrievedOn": "2026-12-01"},
            "license": {"id": "CC BY 4.0", "url": "https://creativecommons.org/licenses/by/4.0/"},
        }

    def test_valid_records_are_counted_and_output_deterministically(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            source = tmp / "input.jsonl"
            source.write_text(json.dumps(self.record) + "\n", encoding="utf-8")
            stats = ingest_dataset.ingest(source, tmp / "out.jsonl", tmp / "stats.json")
            self.assertEqual(stats["recordCount"], 1)
            self.assertEqual(stats["subjectCount"], 1)
            stored = json.loads((tmp / "out.jsonl").read_text(encoding="utf-8"))
            self.assertEqual(stored["license"]["id"], "CC BY 4.0")
            self.assertEqual(len(stored["id"]), 24)

    def test_duplicate_content_is_not_counted_twice(self):
        second = dict(self.record, id="different-id", topic="Binary search ")
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            source = tmp / "input.jsonl"
            source.write_text("\n".join(map(json.dumps, [self.record, second])), encoding="utf-8")
            stats = ingest_dataset.ingest(source, tmp / "out.jsonl", tmp / "stats.json")
            self.assertEqual(stats["recordCount"], 1)
            self.assertEqual(stats["duplicateCount"], 1)

    def test_missing_license_is_rejected_not_guessed(self):
        invalid = dict(self.record, license={"id": "UNDECLARED", "url": "https://example.org/license"})
        with self.assertRaisesRegex(ValueError, "exact license"):
            ingest_dataset.normalize(invalid, 1)

    def test_non_https_source_is_rejected(self):
        invalid = dict(self.record, source=dict(self.record["source"], url="http://example.org/record"))
        with self.assertRaisesRegex(ValueError, "HTTPS source.url"):
            ingest_dataset.normalize(invalid, 1)


if __name__ == "__main__":
    unittest.main()
