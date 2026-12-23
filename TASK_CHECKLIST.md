# Task Checklist — Applied AI / Vaidh

Use this alongside `VS_CODE_AGENT_INSTRUCTIONS.md` and the original `Applied_AI_Assignment.pdf`.

## Setup and project
- [ ] Read assignment PDF, README, DATA_FORMAT, required_inputs, scenario_checks and meeting annotation guide.
- [ ] Confirm corpus has 244 records / 1,000,000 words and meeting splits are 80/10/10.
- [ ] Create app skeleton, pinned dependencies, setup instructions and output directories.
- [ ] Keep original data unchanged; create reproducible configs and seeds.

## Task 1 — Intake / OCR / NER
- [ ] Process exact four public PDF pages only.
- [ ] Process all five one-page client PDFs.
- [ ] OCR both synthetic scan pages and compare to supplied ground truth.
- [ ] Hash duplicate Hindi PDF and retain alias.
- [ ] Preserve page/text offsets, ownership, versions and provenance.
- [ ] Implement entity extraction and clickable source evidence.
- [ ] Report CER or NER metrics, sample size and limitation.

## Task 2 — Search / graph
- [ ] Sparse index covers all 244 records.
- [ ] Dense index covers all 244 records.
- [ ] Hybrid combines both and displays coverage.
- [ ] Typed question and petition-derived Q10 flow work.
- [ ] Apply Q01–Q10 court/date/type restrictions.
- [ ] Produce cited 3–5 sentence answer when supported; state insufficient evidence otherwise.
- [ ] Save Sparse/Dense/Hybrid rankings and metrics.
- [ ] Build 10–15 record public graph including judgments and statute.
- [ ] Include Q09 in three graph tests; save evidence for each edge.
- [ ] Compare graph off/on and show path plus useful/unsuccessful attempt.

## Task 3 — Reranker
- [ ] At least 60 checked pairs, 10+ questions, 5+ train families.
- [ ] Every question has positive, negative and hard-negative examples.
- [ ] Hold out complete validation families; 3+ questions across 2+ families.
- [ ] Exclude public eval cases/questions/reference passages from training.
- [ ] Train baseline and one ablation; choose on validation MRR@5.
- [ ] Retrain both on all permitted pairs and freeze before public evaluation.
- [ ] Same Hybrid candidate pool (up to 20) for both rerankers.
- [ ] Report Recall@5 and MRR@5 per Q01–Q10 and averages.
- [ ] Save pairs, splits, configs, logs, predictions and model checkpoints.

## Task 4 — Evidence and meetings
- [ ] Extract comparison values dynamically from selected A docs.
- [ ] Show petition vs response status/amount/payment date; petition date is missing.
- [ ] Clicking amount/date opens exact source sentence/page.
- [ ] response_v1 old citation remains available after response_v2 selected.
- [ ] Claim checker runs C01–C09 without reading expected labels as inputs.
- [ ] Demonstrate C03/C04 original vs corrected evidence counterfactual.
- [ ] Train one contextual 12-role model on train only; tune on dev only.
- [ ] Compare initial and fine-tuned on same public_eval spans.
- [ ] Report macro-F1 and per-class precision/recall/F1/counts.
- [ ] Generate source-linked Client A minutes from predicted roles.

## Task 5 — Reliability
- [ ] Client A/B private evidence, meeting content and outputs isolated.
- [ ] Client B cannot access `A-CEDAR-741` or Client A meeting data.
- [ ] Cache keys include client and document version.
- [ ] Duplicate, revision, scope-A, scope-B and failure scenario checks pass.
- [ ] Measure before/after latency, quality and RAM on same requests.
- [ ] Time one full-corpus search config over ten public cases.
- [ ] Show simulated failure and diagnostics.
- [ ] Explain growth bottleneck and GPU relevance.

## Final submission
- [ ] Local app launches from documented command.
- [ ] Tests run and results saved.
- [ ] README and dependencies complete.
- [ ] Technical report is no more than two pages.
- [ ] Code ZIP includes source, checked pairs, artifacts/reproduction instructions, logs and predictions.
- [ ] 3–4 minute demo video recorded.
- [ ] Ten handwritten assignment-page-12 answers scanned into one PDF.
- [ ] Review all files and manually submit before 25 Dec 2026, 11:00 AM IST.
