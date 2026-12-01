# AI Study Assistant — implementation plan

## Repository audit (2026-12-01)

The public `main` branch is a 13-file static HTML/CSS/JavaScript site. It has no package/build/test setup, server, database, authentication or model API. The current `data/subjects/index.json` lists 9 subjects and 29 actual topic records. All 29 have summaries, but no source or license metadata. The current answer engine is keyword matching over all records in memory; it is intentionally not a generative model. The profile is local-only, and conversation history is stored in `localStorage`.

Baseline gaps confirmed by code inspection: imported conversations are unsupported; saved message HTML is reinserted without import validation; the settings dialog only saves a display name and exports/deletes history; history has no search or rename; there is no independent dataset validator, meaningful build/test command or mobile test harness. The existing GitHub Actions workflow only prints placeholder text. The production URL currently responds with HTTP 200. There is no Vercel CLI/token in this environment, so Vercel project configuration and the requested domain cannot be edited directly; this task will rely on the repository's existing GitHub-to-Vercel integration and smoke-check the live URL after pushing.

## Implementation approach

Keep the current dependency-free static architecture and preserve the local-only/no-external-AI promise. Make application behavior honest and safe: validate the dataset and imported JSON, render only an allowlisted subset of stored markup, retain independent persistent conversations, and expose the actual corpus/provenance status. Add repeatable validation/build/test commands and CI checks. Implement the most important missing local-user features that can be verified without a backend; explicitly label unsupported features rather than simulating accounts, cross-device sync, open-ended AI, or unavailable dataset facts.

For data scale, add a reproducible JSONL ingestion/normalization path with schema checks, deduplication, required per-record provenance and license metadata, and generated actual statistics. Do not inflate counts or pass records without source/license declarations. Existing records remain classified as legacy notes with source and license unrecorded until their provenance can be established. Candidate educational content must be checked at the source and at the individual title/page level: OpenStax announced that newly released and updated titles have transitioned to CC BY-NC-SA 4.0, with limited exceptions; Wikibooks is generally CC BY-SA 4.0/GFDL, with page-level exceptions and attribution/share-alike obligations. Neither source will be bulk-copied without verifying title-specific terms and implementing compatible attribution.

## Project structure

- `index.html`, `style.css`, `script.js`: the existing mobile-first local chat application.
- `data/subjects/`: subject JSON files and the actual-count manifest.
- `scripts/`: dataset validation, deterministic ingest/statistics, and static build checks.
- `tests/`: dependency-free tests for search, chat persistence/validation helpers, and dataset behavior where practical.
- `.github/workflows/`: automated validation on pushes and pull requests.
- `DATA_SOURCES.md`: provenance and licensing status, including verified sources and unresolved legacy records.

## Design direction

Three plausible styles: quiet editorial notebook (0.05), premium glass study desk (0.06), warm campus library (0.04). Chosen: premium glass study desk. Design Movement: restrained liquid-glass interface with an editorial study-tool hierarchy. Core Principles: readable first, local/privacy status visible, mobile actions reachable, glass effects used sparingly. Color Philosophy: soft paper neutrals with a muted indigo accent signal calm focus without reducing contrast. Layout Paradigm: compact navigation rail plus a vertically focused conversation workspace. Signature Elements: translucent panels and compact subject chips. Interaction Philosophy: immediate, reversible local actions with clear destructive-action warnings. Animation: subtle and optional, respecting reduced-motion preferences. Typography System: system sans-serif for UI and a readable monospace for code; consistent heading/body hierarchy. Brand Essence: a transparent, local-first study companion for students; calm, clear, honest. Brand Voice: direct and supportive; examples: “Search the notes we actually have.” and “This library is small; here is what matched.” Wordmark & Logo: simple four-point study spark beside the STUDYAI wordmark. Signature Brand Color: muted indigo.

## Material constraints

The million-record target cannot be truthfully fulfilled from the current 29 records, and no source dataset has been selected and licensed for redistribution. This pass must not invent a million records. The ingestion pipeline and actual statistics will make future expansion reproducible; the live UI must report the actual verified/known counts and the unresolved provenance status. No third-party AI API or secret is to be added. Deployment status can only be confirmed through a successful live HTTP smoke check because Vercel credentials/project controls are unavailable here.
