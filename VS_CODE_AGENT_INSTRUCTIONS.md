# VS Code Agent Instructions — Applied AI Developer Assignment (Vaidh)

**Purpose:** Give this file to the coding agent in VS Code (GitHub Copilot Agent, Continue, Cline, Roo Code, or another coding agent) together with the complete `Applied_AI_Student_Pack` folder. The agent must implement the assignment in the workspace, run it, test it, and prepare a submission-ready project ZIP. This document is an implementation brief, not a replacement for the original assignment PDF.

## 1. Start here and operating rules

1. Read these files completely before coding:
   - `Applied_AI_Assignment.pdf` (authoritative five-task requirements and submission rules)
   - `README.md`
   - `DATA_FORMAT.md`
   - `data/required_inputs.json`
   - `data/scenario_checks.json`
   - `data/meetings/label_schema.json`
   - `data/meetings/ANNOTATION_GUIDE.md`
2. Treat the supplied assignment and dataset as the source of truth. Do not invent missing facts, expected scores, source passages, or successful test results.
3. Build one local application named **Vaidh**. A straightforward Streamlit UI is acceptable. No login, paid API, GPU, or production deployment is required. CPU-first implementation is preferred.
4. Keep all paths relative to the project root. Do not alter, rewrite, reclean, or replace the supplied source data. Store generated indexes, models, logs, predictions, reports and caches in clearly named project output folders.
5. Work in stages. First produce a runnable end-to-end baseline, then complete each task and evaluation. Keep the app usable if an optional model is unavailable; show a clear diagnostic and a limited result rather than crashing or fabricating an answer.
6. Do not hardcode the sample amounts/dates or populate UI results from reference files. Extract values from the selected source documents. Reference files are for evaluation/checking only.
7. Record reasonable assumptions, library/model versions, commands, hardware, known limitations and any incomplete requirements in the project README.

## 2. Required final project structure

Create a clean structure similar to this (adjust if technically justified):

```text
Applied_AI_Student_Pack/
  app.py
  README.md
  requirements.txt
  .env.example                 # no real secrets
  src/
    ingestion/                 # PDF extraction, OCR, hashing, provenance
    search/                    # BM25, dense retrieval, hybrid, graph
    ranking/                   # checked pairs, rerankers, metrics
    review/                    # document comparison, claim checking
    meetings/                  # role classifier, minutes
    security/                  # client scope and cache isolation
    evaluation/                # reproducible evaluation scripts
  configs/
  artifacts/
    indexes/
    models/
  outputs/
    evaluations/
    predictions/
    logs/
    reports/
  tests/
  scripts/
  data/                        # original supplied data; do not modify
  Applied_AI_Assignment.pdf
  DATA_FORMAT.md
  VS_CODE_AGENT_INSTRUCTIONS.md
  TASK_CHECKLIST.md
```

Do not duplicate large input data unnecessarily. Keep the original supplied dataset paths working. Add a `.gitignore` for caches, virtual environments, model checkpoints and secrets where appropriate.

## 3. Product requirements — one Vaidh application

Provide a simple navigation structure with these sections/tabs:

- **Document intake & OCR**
- **Legal search & cited answers**
- **Graph-assisted search**
- **Passage reranker**
- **Client evidence comparison & claim checking**
- **Meeting roles & minutes**
- **Reliability, isolation & evaluation**

Every displayed factual result must expose a source link or an exact source location. Distinguish a party's assertion from a court finding. Preserve uncertainty and missing values. Include a client selector for Client A / Client B and enforce scope in every retrieval, display, generated output and cache key.

## 4. Task 1 — Document ingestion, OCR, NER and provenance

### Inputs to process

Use `data/required_inputs.json` as the exact file/page mapping. Process only:

- `data/raw_pdfs/statute-contract_source_en.pdf`, physical viewer page 31 only.
- `data/raw_pdfs/statute_contract_source_hi.pdf`, physical viewer page 2 only.
- `data/raw_pdfs/controlled_ocr_en_scan.pdf`, page 1 only (OCR).
- `data/raw_pdfs/controlled_ocr_hi_scan.pdf`, page 1 only (OCR).
- All five one-page client PDFs under `data/matters/`.

Do not extract the full statutes. Keep original PDFs available for source viewing. The two Hindi statute filenames are byte-identical by design: recognise the duplicate by hash/content and retain an alias; do not treat it as another legal document.

### Implement

- Extract native selectable text where reliable; OCR image-only pages using appropriate English/Hindi OCR. Check extracted text against the visible page. Preserve negation, amounts, dates, names and legal references.
- Display extracted text and page image/source, with page number and extraction method.
- Add NER or a transparent hybrid of model + rules for names, organisations, dates, amounts and law references. Clicking an entity must open its exact source page and text span.
- Track file identity, SHA-256, source type, owner (`shared`, `client_a`, `client_b`), version, aliases and provenance.
- Keep original and corrected copies. A correction creates a new version; it must not invalidate old citations.
- Prepare the 244-record legal corpus for retrieval without recleaning it. Preserve document IDs and source character offsets. Map statute text to source PDF pages; judgments link to supplied text and offsets.
- Evaluate OCR against `data/references/ocr_ground_truth.jsonl` for the two synthetic scans (CER), OR evaluate NER against a small manually checked entity sample (precision/recall/F1). Report sample size, raw score and at least one error/limitation. Do not claim visual OCR quality without checking source pages.

## 5. Task 2 — Sparse, dense, hybrid legal search and graph retrieval

### Full corpus

- Index **all 244 records / 1,000,000 words** in `data/clean_corpus/documents.jsonl`.
- Build a sparse BM25-style index and a dense embedding index. Hybrid must combine both result lists (for example reciprocal-rank fusion); document the method.
- Show corpus coverage counts for each index. Build indexes once and persist them.
- Support typed questions and a question derived from Client A's petition. Derive Q10 from the actual petition text and freeze the wording across all comparisons.
- Apply each query's court/date/document-type filters from `data/evaluation/retrieval_queries.jsonl`. Null means no filter. Explain missing metadata and show at least one misleading word match or date-filter example.
- Return ranked passages and a concise 3–5 sentence answer when evidence permits. Link each claim/sentence to supporting passages; include evidence against the client's position where relevant. If the sources do not answer, say so.

### Evaluation

- Run Q01–Q10 using Sparse, Dense and Hybrid.
- Score with Recall@5 or MRR@5 for Task 2; Task 3 must report both metrics.
- Use `retrieval_reference_passages.jsonl` only as known-positive evaluation references. Never insert missing positive passages into a retrieved pool.
- Save per-query outputs, metric values, averages and error/limitations. Declare a consistent passage matching rule: same source document/version and meaningful source-span overlap; count each reference once. For document scoring, match document_id and deduplicate before top five.

### Graph test

- Build one small graph over 10–15 public corpus records, including judgments and a statutory extract, selected using references/search evidence. Include Q09 in the three graph test questions.
- Extract only relationships supported by exact source passages. Save the evidence for each edge. A citation means “mentioned”, not “endorsed” or “current law”.
- Show one path, supporting text and any passage it retrieves. Compare graph off/on for the same three questions, same base search and same filters using the same metric. Integrate graph passages into the existing cited-answer UI. Explain unsuccessful/noisy links and cases where graph adds no value.
- Graph must never bypass court/date/type restrictions or client permissions.

## 6. Task 3 — Train and evaluate a passage reranker

- Create at least **60 checked question–passage pairs**, at least **10 distinct questions** from at least **five train case families**. Include relevant (1), irrelevant (0) and hard negatives. Each question must have both positive and negative passages.
- Save `question_id`, question, exact passage, `document_id`, offsets or source-linked passage ID, label and reason. Verify each pair against the original source context. AI may propose examples but cannot be treated as verification.
- Hold out complete case families before training. Validation must include at least three distinct questions from at least two held-out families, each with relevant and irrelevant passages. Validation rows may be included in the 60 total pairs but must not update training weights.
- Exclude Q01–Q10, public reference passages and public evaluation cases from training, including quoted reference text in other cases.
- Train a lightweight passage scoring/reranking model. Pretrained embeddings may remain fixed. Choose an objective and select settings using average validation MRR@5 (not classification accuracy alone).
- Run one ablation changing exactly one training/data choice. Select preferred config on validation. Retrain both configurations on all training pairs using chosen settings, freeze both before public evaluation, and do not select by public scores.
- For each Q01–Q10, retrieve up to 20 Hybrid candidates (or all if fewer). Give the exact same candidate pool to both frozen rerankers. Compare Hybrid original order and both reranked orders. Report Recall@5 and MRR@5 per query and ten-query average. Reordering only the first five cannot change Recall@5; make sure the candidate pool/ranking design follows the assignment's rule.
- Save checked pairs, family split, training configs, logs, predictions, checkpoints/reproduction code and numeric scores. Display the result orders, validation-selected configuration and metric table in the UI.

## 7. Task 4 — Client document comparison, citation checking and meeting understanding

### A. Document comparison

- Let user select Client A petition and either reply version. Extract values dynamically from selected PDF text.
- Compare payment status, amount and actual payment date side by side. The source documents are party statements, not verified payment facts. The petition's receipt date is missing; do not borrow a date from the reply or an invoice/due date.
- Clicking a populated comparison cell opens the exact sentence and page/text location.
- Start with `response_v1.pdf`; let user select `response_v2.pdf` as current. The corrected reply says 30 March 2026, while the old reply says 28 March 2026. Old citations must still open the original and indicate a newer version exists.
- Do not hardcode the values or use `review_example.json` to populate the UI; use it only to check extraction.

### B. Claim/citation checker

- Implement a content-based checker that returns `supported`, `unsupported` or `needs review`, with a reason. A working hyperlink alone is not support.
- Demonstrate the same unchanged claim with original evidence (supports 28 March) and corrected evidence (does not support 28 March).
- Run all C01–C09 in `data/references/claim_checks.jsonl`. Expected labels may be used only for scoring, never passed into the checker. Respect client permissions. Report accuracy or false acceptance rate, counts by decision and at least one error/limitation.

### C. Meeting classifier and Client A minutes

- Use `train.jsonl` (80 meetings), `dev.jsonl` (10) and `public_eval.jsonl` (10) in `data/meetings/`. Load full transcript from each row's `source_file` relative to pack root. Use supplied span boundaries.
- Fine-tune one compact pretrained contextual classifier by updating weights or an adapter. Exactly one of the 12 labels from `label_schema.json` per supplied span. Follow `ANNOTATION_GUIDE.md`.
- Build an initial baseline with the same architecture, label mapping, spans and context rules; an initialized 12-label head is acceptable. Tune only on dev. Compare initial and fine-tuned models on identical public_eval spans using macro-F1 and per-class precision, recall, F1 and counts. Use fixed 12-class macro averaging; use zero for undefined F1. Save logs and predictions.
- Generate Client A minutes from predicted roles and show beside its documents: relevant statements, decisions, required documents, pending actions, risks and dates. Cite transcript passages. Responsible person/deadline must be `not stated` unless explicitly present. Respect later revisions/cancellations; do not convert tentative recommendations into active tasks.
- Client A's meeting is in public_eval but remains private Client A evidence. Client B must never see its transcript, minutes, predictions or cached outputs. Do not train on Client A's public_eval meeting.
- Do not build extra meeting models, audio transcription, calendar integration, segmentation training or a separate summarisation model.

## 8. Task 5 — Reliability, client isolation, updates and performance

- Public law is shared. Private matter files, meeting transcripts, minutes, predictions, generated outputs and caches are client-scoped.
- Client B must not see Client A private text or marker `A-CEDAR-741`; Client A transcript/minutes/cache must also be inaccessible after switching to B. A folder filter is sufficient; login is not required.
- Cache keys must include client scope, document ID/version and relevant model/config version. Invalidate/recompute outputs when selected document version or client changes.
- Implement all checks in `data/scenario_checks.json`: duplicate upload, corrected copy, A/B scope and simulated failure.
- Improve one measured slow/costly step. Measure before and after on same machine and same requests, including quality, latency and RAM. State repeats and cache conditions. Time one stated search configuration across ten public cases against the full corpus. Do not claim an improvement if measurements do not show one.
- Simulate an unreadable file or unavailable model. Show a predictable, structured error/limited result and diagnostic details identifying the failed step.
- Explain likely bottleneck as corpus grows and whether GPU helps; no larger deployment required.

## 9. Engineering and quality requirements

- Add unit/integration tests for PDF page selection, hash duplicate detection, source offsets, versioned citations, search filters, evaluation metrics, client isolation, cache isolation and failure handling.
- Add a one-command setup and launch path. Prefer `python -m venv .venv`, dependency install, then `streamlit run app.py` (or document your chosen framework).
- Keep optional heavyweight models lazy-loaded and provide CPU-compatible fallback where possible. Pin tested dependency versions. Do not put API keys in source code.
- Add progress/status and actionable error messages for long operations. Do not silently swallow exceptions.
- Add source viewers (PDF page or exact text excerpt) for all citations.
- Use reproducible random seeds and save configurations. Never fabricate evaluation results; if a stage cannot run, mark it incomplete and explain why.
- Ensure all generated outputs are downloadable from the app where useful (reports, CSV/JSON metrics, checked pairs, logs and model artifacts as practical).

## 10. Submission package

The original pack states the deadline is **25 December 2026, 11:00 AM IST**. Prepare:

1. **Code ZIP** with source, README, dependencies, training/evaluation code, checked examples, model artifacts or reproduction instructions, logs/predictions and a technical report of at most two pages.
2. **3–4 minute demo video** showing the running app and key flows.
3. **One scanned PDF** containing all ten handwritten answers from assignment page 12.

The submission form is linked in the original pack README. Do not submit until the user has reviewed the generated package and manually completed the handwritten-answer/video requirements.

## 11. Execution order and checkpoints

Follow this order and keep a checklist updated:

1. Inspect dataset, confirm paths/counts, create environment and project skeleton.
2. Implement file registry, hashing, client scopes, PDF extraction/OCR and source viewer.
3. Implement corpus chunking/indexes, Sparse/Dense/Hybrid retrieval and Q01–Q10 evaluation.
4. Implement the small graph experiment and graph off/on comparison.
5. Create and verify reranker pairs; split by family; train baseline + one ablation; freeze and evaluate.
6. Implement dynamic payment comparison and claim checker.
7. Train meeting classifier; evaluate initial vs fine-tuned; generate Client A minutes.
8. Implement performance experiment, simulated failure, corrected-version flow and client isolation tests.
9. Run all tests; launch the app; capture evidence; write technical report and README.
10. Package final ZIP and list exactly what is complete, partial or not completed.

At each checkpoint, run the relevant tests and save results. Do not move on while a foundational failure would invalidate later evaluation.

## 12. Definition of done

The task is done only when:

- The app launches locally using documented commands.
- All five assignment tasks have visible working flows or are explicitly marked incomplete with reasons.
- Both required trainable components are actually trained and their artifacts/logs are saved (or a transparent blocker is reported; do not pretend training occurred).
- Search, reranker and meeting evaluations are reproducible and use the required splits/metrics.
- Every factual answer/result has inspectable source evidence.
- Client A/B isolation, corrected version and failure scenarios pass tests.
- README, technical report (≤2 pages), dependencies, tests and submission ZIP are present.

**Agent response expected:** At the end, provide (a) a concise implementation summary, (b) exact run commands, (c) test/evaluation results with sample sizes, (d) artifact locations, (e) known gaps, and (f) path to the final ZIP. Do not claim success for any item that was not run and verified.
