# Dataset provenance and reuse status

## Current repository records

`data/subjects/` contains nine subject JSON files and 29 topic records. Each legacy record now carries explicit metadata stating that its source was not recorded and that its license is undeclared. The educational text was not changed as part of this metadata update. These 29 records count as existing bundled notes, but **0 are verified as source- and license-compliant open data**. A topic summary or keyword list is not evidence of a source license. Do not relabel the legacy notes as CC-licensed or attribute them to sources that were not recorded.

## Candidate source constraints (reviewed 2026-12-01)

- [OpenStax textbook licensing information](https://help.openstax.org/s/article/Licensing-information-of-OpenStax-textbooks) is the official policy entry point. OpenStax's [2026 licensing update](https://openstax.org/blog/openstax-licensing) says the library has transitioned to CC BY-NC-SA 4.0 for newly released and updated titles, with limited exceptions. The license can vary by title/edition and carries non-commercial/share-alike terms. Check the exact title, edition, and license notice before importing any content.
- [Wikibooks copyright policy](https://en.wikibooks.org/wiki/Wikibooks:Copyrights) states most text is dual-licensed CC BY-SA 4.0 and GFDL, while some pages have page-level license exceptions. Attribution, license notice, and share-alike requirements apply; verify each module's page/history/discussion details before reuse.
- [Creative Commons reuse guidance](https://creativecommons.org/reusing-cc-licensed-content/) recommends TASL attribution: Title, Author, Source URL, License; include change notices where material is adapted.

## Safe ingestion rules

Use `python3 scripts/ingest_dataset.py input.jsonl`. Every imported record must retain a source title and HTTPS URL, attribution, exact license identifier and HTTPS license URL, ISO retrieval date, and the content fields required by the record schema. The pipeline rejects unknown licenses, missing attribution, malformed records and mismatched question/answer lists. It deduplicates normalized content and reports actual subject, category, language and record counts. It does not download, scrape or fabricate educational material. The current UI continues to use the checked-in subject JSON files; ingestion output is staged separately for later review before inclusion.
