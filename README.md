# Applied AI assignment — start here

1. Read **Applied_AI_Assignment.pdf** for the five tasks, examples, metrics and submission requirements.
2. All datasets are already extracted. Use the paths below; no additional archive needs unpacking.
3. Build one local app. Streamlit, Gradio or another minimal UI is sufficient; visual polish is not assessed. Libraries, pretrained models and AI tools are allowed. No starter code or prepared models/indexes are supplied.

| Location | What it contains |
| --- | --- |
| `data/clean_corpus/` | The full legal library: **244 records / 1,000,000 words**, plus case splits. |
| `data/raw_pdfs/` | Public PDF samples and statute originals. Process only the four pages named in the assignment and required-input file. |
| `data/matters/` | Client A and B documents; keep each client's private evidence separate. |
| `data/meetings/` | **All meeting data together:** `train.jsonl` (80 meetings), `dev.jsonl` (10), `public_eval.jsonl` (10), original `.txt` transcripts, manifest, label schema and annotation guide. |
| `data/evaluation/` and `data/references/` | Supplied search questions, evidence passages, OCR references and claim checks. |

**Exact file/page mapping:** `data/required_inputs.json`. **Field definitions:** `DATA_FORMAT.md`.
`dataset_statistics.json` gives counts; `file_manifest.json` gives file sizes/checksums. The Hindi duplicate PDF is deliberate: Task 1 uses it to test identical uploads. It is not another training document.

Train two components: the Task 3 passage scorer and the Task 4 contextual meeting-role classifier.
Create at least **60 checked relevance pairs**, using at least ten distinct questions from five training case families. Reserve complete families for validation: **at least three questions from two case families**, each with relevant and irrelevant passages. These rows can be part of the 60 total; extra annotation is unnecessary. The ten supplied search cases are evaluation only. For the public reranking comparison, retrieve up to **20 Hybrid passages per question**, use the same pool for both frozen configurations, and score their first five results with Recall@5 and MRR@5.

**Start meeting training with `data/meetings/train.jsonl`; use `dev.jsonl` for validation and `public_eval.jsonl` for evaluation in that same folder.** Each annotation row points to its `.txt` source through `source_file`; load that path relative to the pack root for full meeting context. Full transcripts are stored once, not embedded again in the JSONL. Meeting splits are **80 train / 10 dev / 10 public_eval**. Use the supplied span boundaries and one of the 12 roles per span; tune only on dev. An initialised 12-label classification head is acceptable as the initial baseline; explain it. Use the same architecture, label mapping, spans and context rules before/after fine-tuning, and compare macro-F1 and per-class results. Show Client A's predicted roles and minutes beside its documents. Client isolation also covers meeting transcripts, generated minutes and cached outputs; public_eval is a split, not permission for another client. Extract comparison values dynamically from selected documents; reference files are for checking only. The PDF has the full requirements.

The legal corpus is supplied source text, not a certification of current law. OCR scans, client documents and meetings are synthetic. Meeting labels are provisional; recurring phrases/templates limit generalisation. All twelve audited action-item corrections are already applied. Preserve source links, uncertainty and missing values.

**Complete the assignment to the best of your knowledge and ability. Individual technical guidance, clarifications or solution hints will not be provided. Make reasonable assumptions and record them in your README. You may report problems accessing files or the submission form.**

## Submit

**Deadline: 25 December 2026, 11:00 AM IST.** Use the [Applied AI candidate submission form](https://docs.google.com/forms/d/e/1FAIpQLSfzINWYnWdxJ_SdruZpHmeEdJdGP8km21KB4qbDC38IWuqFzQ/viewform).

- **Code ZIP**, including your README, dependencies, training/evaluation code, checked examples, model artifacts/reproduction instructions, logs/predictions and a technical report of at most two pages.
- **3–4 minute demo video** of the running app.
- **One scanned PDF containing all ten handwritten answers** from assignment page 12.

Fill in the required academic details. The GitHub link is optional. Use accessible sharing links and check that the form records your submission.

## Vaidh implementation commands

```bat
python -m venv .venv
.venv\Scripts\activate
python -m pip install -r requirements.txt
python scripts\prepare_ingestion.py
python scripts\build_indexes.py
python scripts\prepare_reranker_pairs.py
python scripts\train_reranker.py
python scripts\train_meetings.py
python scripts\evaluate_search.py
python scripts\evaluate_public_reranker.py
streamlit run app.py
```

## Production-style launch

For a Windows host, install dependencies once, then start with the hardened localhost binding:

```powershell
python -m pip install -r requirements.txt
.\run_production.ps1
```

For a container deployment:

```powershell
docker compose up --build -d
docker compose ps
docker compose logs -f vaidh
```

The Compose port is bound to `127.0.0.1` and should sit behind an authenticated TLS reverse proxy for remote use. Vaidh has no built-in user authentication or authorization; do not expose it directly to the internet or use it for real client records without a security review and appropriate access controls. The demo dataset contains synthetic private-matter examples.

Vercel does not run this Streamlit server as-is; the separate static browser app is deployed at [Vaidh on Vercel](https://vaidh-legal-research.vercel.app/). That public demo includes all supplied synthetic matter and meeting files, model data, and evaluation data. Every bundled file is publicly downloadable, and the client selector is not an authentication boundary. Never add real or confidential client data.

## Reproduction and limitations

Generated indexes, checked pairs, logs, predictions and PDF page images are stored in `artifacts/` and `outputs/`. The supplied `data/` directory is unchanged.

- Search: BM25 plus TF-IDF dense cosine retrieval with reciprocal-rank fusion.
- Reranker: logistic question/passage TF-IDF scorer; public reranker uses the same 20-document Hybrid pool for every query.
- Meetings: supplied spans, 350-character preceding context, 12-label logistic head. Initial baseline is deterministic majority; fine-tuned weights are trained only on `train.jsonl` and tuned on dev.
- OCR: native text extraction for required native PDFs; controlled scans can use Tesseract where installed.
- Isolation: matter-aware UI and private source paths separate Client A and B. This is not authentication.

Known gaps: no paid API or external pretrained embeddings, Tesseract availability depends on the host, and the reranker public metric is a modest checked-pair baseline. The technical report is at `outputs/reports/technical_report.md`.
