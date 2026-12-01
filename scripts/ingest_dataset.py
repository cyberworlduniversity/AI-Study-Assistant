#!/usr/bin/env python3
"""Validate, deduplicate, and index an explicitly licensed educational JSONL batch.

Input is one JSON object per line. Accepted records preserve full source/license
metadata; this tool does not scrape, paraphrase, or fabricate educational content.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import unicodedata
from collections import Counter
from datetime import date
from pathlib import Path
from urllib.parse import urlparse

REQUIRED_TEXT = ("subject", "category", "topic", "language", "difficulty", "definition")
UNKNOWN = {"", "unknown", "undeclared", "not recorded", "unspecified", "n/a"}


def valid_https(value):
    parsed = urlparse(str(value or ""))
    return parsed.scheme == "https" and bool(parsed.netloc)


def normalize(record, line_number):
    where = f"line {line_number}"
    if not isinstance(record, dict):
        raise ValueError(f"{where}: expected a JSON object")
    for field in REQUIRED_TEXT:
        if not isinstance(record.get(field), str) or not record[field].strip():
            raise ValueError(f"{where}: {field} is required")
    source, license_info = record.get("source"), record.get("license")
    if not isinstance(source, dict) or not valid_https(source.get("url")) or not source.get("title"):
        raise ValueError(f"{where}: source.title and an HTTPS source.url are required")
    if not isinstance(license_info, dict):
        raise ValueError(f"{where}: license metadata object is required")
    for field in ("id", "url"):
        if str(license_info.get(field, "")).casefold() in UNKNOWN:
            raise ValueError(f"{where}: license.{field} must identify the exact license")
    if not valid_https(license_info["url"]):
        raise ValueError(f"{where}: license.url must be HTTPS")
    if not source.get("attribution"):
        raise ValueError(f"{where}: source.attribution is required")
    if not source.get("retrievedOn"):
        raise ValueError(f"{where}: source.retrievedOn is required")
    try:
        date.fromisoformat(source["retrievedOn"])
    except (TypeError, ValueError) as exc:
        raise ValueError(f"{where}: source.retrievedOn must be an ISO date") from exc
    if not record.get("explanation") and not record.get("definition"):
        raise ValueError(f"{where}: definition or explanation is required")
    for field in ("keyPoints", "examples", "codeExamples", "relatedConcepts", "questions", "answers"):
        if field in record and not isinstance(record[field], list):
            raise ValueError(f"{where}: {field} must be an array")
    if len(record.get("questions", [])) != len(record.get("answers", [])):
        raise ValueError(f"{where}: questions and answers must have matching lengths")
    clean = dict(record)
    clean["subject"] = record["subject"].strip()
    clean["category"] = record["category"].strip()
    clean["topic"] = record["topic"].strip()
    clean["language"] = record["language"].strip().lower()
    clean["id"] = str(record.get("id") or "").strip()
    if not clean["id"]:
        basis = "\0".join(clean[k] for k in ("subject", "category", "topic", "language"))
        clean["id"] = hashlib.sha256(basis.encode("utf-8")).hexdigest()[:24]
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._/-]{1,180}", clean["id"]):
        raise ValueError(f"{where}: invalid id")
    clean["source"] = dict(source)
    clean["license"] = dict(license_info)
    return clean


def content_key(record):
    text = " ".join([record["subject"], record["topic"], record["definition"], record.get("explanation", "")])
    return unicodedata.normalize("NFKC", text).casefold().strip()


def ingest(input_path: Path, output_path: Path, stats_path: Path):
    accepted, seen_ids, seen_content = [], set(), set()
    errors, duplicate_count = [], 0
    for line_number, raw in enumerate(input_path.read_text(encoding="utf-8").splitlines(), 1):
        if not raw.strip():
            continue
        try:
            record = normalize(json.loads(raw), line_number)
            key = content_key(record)
            if record["id"] in seen_ids or key in seen_content:
                duplicate_count += 1
                continue
            seen_ids.add(record["id"])
            seen_content.add(key)
            accepted.append(record)
        except (json.JSONDecodeError, ValueError) as exc:
            errors.append(str(exc))
    if errors:
        raise ValueError("\n".join(errors))
    accepted.sort(key=lambda r: (r["subject"].casefold(), r["topic"].casefold(), r["id"]))
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text("".join(json.dumps(r, ensure_ascii=False, sort_keys=True) + "\n" for r in accepted), encoding="utf-8")
    stats = {
        "recordCount": len(accepted),
        "subjectCount": len({r["subject"] for r in accepted}),
        "categoryCount": len({r["category"] for r in accepted}),
        "duplicateCount": duplicate_count,
        "languageCounts": dict(sorted(Counter(r["language"] for r in accepted).items())),
        "sourceCounts": dict(sorted(Counter(r["source"]["url"] for r in accepted).items())),
        "generatedFrom": input_path.name,
    }
    stats_path.parent.mkdir(parents=True, exist_ok=True)
    stats_path.write_text(json.dumps(stats, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return stats


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path, help="input .jsonl")
    parser.add_argument("--output", type=Path, default=Path("data/ingested/records.jsonl"))
    parser.add_argument("--stats", type=Path, default=Path("data/ingested/stats.json"))
    args = parser.parse_args()
    try:
        stats = ingest(args.input, args.output, args.stats)
    except (OSError, ValueError) as exc:
        print(f"INGESTION FAILED\n{exc}", file=sys.stderr)
        return 1
    print(json.dumps(stats, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
