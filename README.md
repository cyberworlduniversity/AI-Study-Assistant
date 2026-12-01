# AI Study Assistant

A dependency-free, local-first study companion built with HTML, CSS and JavaScript. The app searches its bundled notes in the browser. It does not call a generative AI service, provide unrestricted world knowledge, or use a backend.

## Current verified library

The checked-in subject index contains **9 subject areas and 29 topic records**. The original source and redistribution license for those legacy records were not recorded. They are therefore counted as existing records but **not** as source/license-verified open educational data. See [DATA_SOURCES.md](DATA_SOURCES.md) for details. No million-record or 1,000-subject target is represented as an achieved count.

## Run locally

Serve the repository directory using any static web server, then open the local URL. For example:

```sh
python3 -m http.server 8000
```

Opening `index.html` directly may prevent browsers from fetching the JSON dataset because of local-file origin restrictions.

## Dataset validation, tests and build

No third-party dependencies are required. Use Python 3.12 or compatible Python 3:

```sh
python3 scripts/validate_dataset.py --json
python3 -m unittest discover -s tests -v
python3 scripts/build_static.py --output /tmp/studyai-build
```

The JSONL ingestion tool refuses records without explicit source, attribution, retrieval date and license metadata. It normalizes IDs, deduplicates exact normalized content and writes actual counts. It does not scrape, invent or paraphrase content. See [DATA_SOURCES.md](DATA_SOURCES.md) before importing material.

## Local profile and storage

There is no online login or account synchronization. Profile and conversation data are stored locally in this browser and may be cleared by the browser or the user. Do not use the demo profile area as secure authentication or store sensitive information in the app.

## Architecture and limitations

The assistant classifies a few common request types and retrieves matching bundled records using client-side text matching. Results are bounded by the content present in the local library. When no suitable record is present, the assistant should say so rather than invent facts. This design is intentionally distinct from a general-purpose language model.

The static app has no backend, database, user accounts or third-party AI dependency. Features that require those capabilities must not be described as synchronization, secure identity or unrestricted AI.
