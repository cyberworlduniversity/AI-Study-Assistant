#!/usr/bin/env python3
"""Validate repository subject files and report actual, not target, counts."""
from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "data/subjects/index.json"
UNKNOWN_LICENSES = {"", "unknown", "undeclared", "not recorded", "unspecified"}


def load_json(path: Path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise ValueError(f"{path.relative_to(ROOT)}: {exc}") from exc


def validate():
    manifest = load_json(MANIFEST)
    if not isinstance(manifest, list) or not manifest:
        raise ValueError("subject index must be a non-empty array")
    subjects, records, errors = set(), [], []
    for item in manifest:
        if not isinstance(item, dict) or not all(item.get(k) for k in ("slug", "name", "file")):
            errors.append("manifest item missing slug/name/file")
            continue
        if item["slug"] in subjects:
            errors.append(f"duplicate subject slug: {item['slug']}")
        subjects.add(item["slug"])
        rel = Path(item["file"])
        if rel.is_absolute() or ".." in rel.parts or not str(rel).startswith("data/subjects/"):
            errors.append(f"unsafe subject path: {item['file']}")
            continue
        path = ROOT / rel
        if not path.is_file():
            errors.append(f"missing subject file: {item['file']}")
            continue
        data = load_json(path)
        if data.get("slug") != item["slug"] or data.get("name") != item["name"]:
            errors.append(f"manifest/subject mismatch: {item['file']}")
        topics = data.get("topics")
        if not isinstance(topics, list):
            errors.append(f"{item['file']}: topics must be an array")
            continue
        if item.get("count") != len(topics):
            errors.append(f"{item['file']}: manifest count {item.get('count')} != actual {len(topics)}")
        for i, record in enumerate(topics):
            where = f"{item['file']} topics[{i}]"
            if not isinstance(record, dict) or not record.get("title") or not record.get("summary"):
                errors.append(f"{where}: title and summary are required")
                continue
            if record.get("id") and not re.fullmatch(r"[a-z0-9][a-z0-9._/-]{1,180}", record["id"]):
                errors.append(f"{where}: invalid id")
            for key in ("source", "license"):
                if not isinstance(record.get(key), dict):
                    errors.append(f"{where}: {key} metadata object is required")
            records.append((item["slug"], record))
    ids = [r.get("id") for _, r in records if r.get("id")]
    duplicates = [identifier for identifier, n in Counter(ids).items() if n > 1]
    errors.extend(f"duplicate record id: {identifier}" for identifier in duplicates)
    unverified = sum(
        (not r.get("source", {}).get("url"))
        or str(r.get("license", {}).get("id", "")).casefold() in UNKNOWN_LICENSES
        for _, r in records
    )
    if errors:
        raise ValueError("\n".join(errors))
    stats = {
        "subjectCount": len(subjects),
        "recordCount": len(records),
        "verifiedSourceAndLicenseCount": len(records) - unverified,
        "unverifiedProvenanceCount": unverified,
        "subjectCounts": {item["slug"]: item["count"] for item in manifest},
    }
    return stats


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--json", action="store_true", help="print machine-readable statistics")
    args = parser.parse_args()
    try:
        stats = validate()
    except ValueError as exc:
        print(f"DATASET INVALID\n{exc}", file=sys.stderr)
        return 1
    if args.json:
        print(json.dumps(stats, ensure_ascii=False, indent=2))
    else:
        print(f"Dataset structure: valid; actual subjects={stats['subjectCount']}, actual records={stats['recordCount']}")
        print(f"Records with verified source and license: {stats['verifiedSourceAndLicenseCount']}; unresolved provenance: {stats['unverifiedProvenanceCount']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
