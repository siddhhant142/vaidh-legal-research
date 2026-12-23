from __future__ import annotations

import json
import shutil
from pathlib import Path

import joblib

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "vercel-demo" / "public"


def load_jsonl(path: Path) -> list[dict]:
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


def write_json(name: str, value: object) -> None:
    (DEST / name).write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")


def export_classifier(name: str, vectorizer_path: Path, model_path: Path) -> None:
    vectorizer = joblib.load(vectorizer_path)
    model = joblib.load(model_path)
    write_json(
        name,
        {
            "features": vectorizer.get_feature_names_out().tolist(),
            "idf": vectorizer.idf_.tolist(),
            "classes": model.classes_.tolist(),
            "coefficients": model.coef_.tolist(),
            "intercepts": model.intercept_.tolist(),
            "ngram_range": list(vectorizer.ngram_range),
            "context_chars": 350 if "meeting" in name else None,
        },
    )


def main() -> None:
    DEST.mkdir(parents=True, exist_ok=True)
    docs = load_jsonl(ROOT / "data" / "clean_corpus" / "documents.jsonl")
    queries = load_jsonl(ROOT / "data" / "evaluation" / "retrieval_queries.jsonl")
    references = load_jsonl(ROOT / "data" / "evaluation" / "retrieval_reference_passages.jsonl")
    reranker = json.loads((ROOT / "outputs" / "evaluations" / "reranker_public_evaluation.json").read_text(encoding="utf-8"))

    public_docs = [
        {
            "document_id": doc["document_id"],
            "title": doc["title"],
            "document_type": doc["document_type"],
            "court": doc.get("court"),
            "decision_date": doc.get("decision_date"),
            "language": doc.get("language"),
            "text": doc["text"],
            "word_count": doc["word_count"],
            "source": doc.get("provenance", {}).get("source_collection", "supplied public corpus"),
            "page_map": doc.get("page_map", []),
            "original_pdf": doc.get("original_pdf"),
        }
        for doc in docs
    ]
    reranker_rows = reranker["results"]
    reranker_full = {
        "results": reranker_rows,
        "hybrid_average_recall": reranker["hybrid_average_recall"],
        "hybrid_average_mrr": reranker["hybrid_average_mrr"],
        "reranked_average_recall": reranker["reranked_average_recall"],
        "reranked_average_mrr": reranker["reranked_average_mrr"],
    }

    registry = json.loads((ROOT / "outputs" / "ingestion" / "file_registry.json").read_text(encoding="utf-8"))
    source_files = DEST / "sources"
    page_images = DEST / "page-images"
    source_files.mkdir(parents=True, exist_ok=True)
    page_images.mkdir(parents=True, exist_ok=True)
    source_records = []
    for record in registry["files"]:
        rel = Path(record["source_file"])
        target = source_files / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / rel, target)
        image_rel = Path(record["image"])
        image_target = page_images / image_rel.name
        shutil.copy2(ROOT / image_rel, image_target)
        source_records.append(
            {
                **record,
                "source_file": "/public/sources/" + rel.as_posix(),
                "image": "/public/page-images/" + image_rel.name,
            }
        )

    for doc in docs:
        original_pdf = doc.get("original_pdf")
        if original_pdf:
            rel = Path(original_pdf)
            target = source_files / rel
            if not target.exists():
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(ROOT / rel, target)

    meeting_records = []
    for split_name in ("train", "dev", "public_eval"):
        for meeting in load_jsonl(ROOT / "data" / "meetings" / f"{split_name}.jsonl"):
            transcript = (ROOT / meeting["source_file"]).read_text(encoding="utf-8")
            meeting_records.append({**meeting, "transcript": transcript})

    claims = load_jsonl(ROOT / "data" / "references" / "claim_checks.jsonl")
    claim_inputs = [
        {key: value for key, value in claim.items() if key not in {"reference_status", "counterfactual_of", "reference_basis"}}
        for claim in claims
    ]
    claim_labels = [
        {"claim_id": claim["claim_id"], "reference_status": claim["reference_status"]}
        for claim in claims
    ]
    meetings_log = json.loads((ROOT / "outputs" / "logs" / "meeting_training.json").read_text(encoding="utf-8"))
    pair_rows = load_jsonl(ROOT / "outputs" / "reranker" / "checked_pairs.jsonl")
    training = {
        key: value
        for key, value in json.loads((ROOT / "outputs" / "logs" / "reranker_training.json").read_text(encoding="utf-8")).items()
    }

    write_json("documents.json", public_docs)
    write_json("queries.json", queries)
    write_json("references.json", references)
    write_json("reranker-evaluation.json", reranker_full)
    write_json("reranker-pairs.json", pair_rows)
    write_json("reranker-training.json", training)
    write_json("reranker-model.json", {
        "vectorizer": joblib.load(ROOT / "artifacts" / "models" / "reranker_baseline_vectorizer.joblib").get_feature_names_out().tolist(),
        "idf": joblib.load(ROOT / "artifacts" / "models" / "reranker_baseline_vectorizer.joblib").idf_.tolist(),
        "coefficients": joblib.load(ROOT / "artifacts" / "models" / "reranker_baseline.joblib").coef_[0].tolist(),
        "intercept": float(joblib.load(ROOT / "artifacts" / "models" / "reranker_baseline.joblib").intercept_[0]),
    })
    export_classifier(
        "meeting-model.json",
        ROOT / "artifacts" / "models" / "meeting_vectorizer.joblib",
        ROOT / "artifacts" / "models" / "meeting_classifier.joblib",
    )
    write_json("meetings.json", meeting_records)
    write_json(
        "meeting-labels.json",
        json.loads((ROOT / "data" / "meetings" / "label_schema.json").read_text(encoding="utf-8"))["labels"],
    )
    write_json("meeting-evaluation.json", meetings_log)
    write_json("sources.json", source_records)
    write_json("claims.json", claim_inputs)
    write_json("claim-evaluation.json", claim_labels)
    write_json(
        "manifest.json",
        {
            "public_corpus_records": len(public_docs),
            "public_corpus_words": sum(doc["word_count"] for doc in public_docs),
            "public_queries": len(queries),
            "private_matter_files_included": True,
            "meeting_transcripts_or_predictions_included": True,
            "private_query_q10_included": True,
            "duplicate_alias_same_bytes": registry["duplicate_alias"]["same_bytes"],
            "runtime": "static browser application; all synthetic assessment data is publicly accessible",
            "access_control": "none; do not use with real client files",
        },
    )
    print(
        f"Exported {len(public_docs)} corpus records, {len(queries)} queries, "
        f"{len(source_records)} source pages, {len(meeting_records)} meetings, {len(pair_rows)} pairs."
    )


if __name__ == "__main__":
    main()
