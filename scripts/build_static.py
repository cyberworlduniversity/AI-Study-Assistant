#!/usr/bin/env python3
"""Create a clean static-site build directory after integrity checks."""
from __future__ import annotations

import argparse
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import validate_dataset  # noqa: E402

REQUIRED = ("index.html", "style.css", "script.js", "data/subjects/index.json")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "dist")
    args = parser.parse_args()
    for rel in REQUIRED:
        if not (ROOT / rel).is_file():
            print(f"Build failed: required file missing: {rel}", file=sys.stderr)
            return 1
    try:
        stats = validate_dataset.validate()
    except ValueError as exc:
        print(f"Build failed: invalid dataset\n{exc}", file=sys.stderr)
        return 1
    output = args.output.resolve()
    if output == ROOT or (ROOT in output.parents and output != ROOT / "dist"):
        # Keep the only in-repository output target separate from all source files.
        print("Build failed: unsafe output directory", file=sys.stderr)
        return 1
    if output.exists():
        shutil.rmtree(output)
    output.mkdir(parents=True)
    for rel in ("index.html", "style.css", "script.js", "data/subjects", "DATA_SOURCES.md"):
        source = ROOT / rel
        destination = output / rel
        if source.is_dir():
            shutil.copytree(source, destination)
        elif source.is_file():
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, destination)
    if not (output / "index.html").is_file():
        print("Build failed: output index.html missing", file=sys.stderr)
        return 1
    print(f"Static build created at {output}; records={stats['recordCount']}, subjects={stats['subjectCount']}, verified provenance={stats['verifiedSourceAndLicenseCount']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
