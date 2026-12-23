from __future__ import annotations

import json
import time
from pathlib import Path

import joblib
from rank_bm25 import BM25Okapi
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from .core import ROOT, read_jsonl


class SearchEngine:
    def __init__(self) -> None:
        self.records = read_jsonl(ROOT / "data" / "clean_corpus" / "documents.jsonl")
        self.splits = {r["document_id"]: r for r in read_jsonl(ROOT / "data" / "clean_corpus" / "splits.jsonl")}
        self.tokenized = [doc["text"].lower().split() for doc in self.records]
        self.bm25 = BM25Okapi(self.tokenized)
        self.vectorizer = TfidfVectorizer(stop_words="english", max_features=50000, sublinear_tf=True)
        self.matrix = self.vectorizer.fit_transform([doc["text"] for doc in self.records])
        self.doc_ids = [doc["document_id"] for doc in self.records]
        self.indexes = ROOT / "artifacts" / "indexes"
        self.indexes.mkdir(parents=True, exist_ok=True)
        joblib.dump(self.vectorizer, self.indexes / "dense_vectorizer.joblib")
        joblib.dump(self.matrix, self.indexes / "dense_matrix.joblib")

    def filters(self, query: dict) -> list[dict]:
        result = []
        for doc in self.records:
            if query.get("court") and doc.get("court") != query["court"]:
                continue
            cutoff = query.get("decision_date_to")
            if cutoff and doc.get("decision_date"):
                if doc["decision_date"] > cutoff:
                    continue
            if query.get("document_type") and doc.get("document_type") != query["document_type"]:
                continue
            result.append(doc)
        return result

    def search(self, question: str, query_meta: dict | None = None, k: int = 20) -> dict:
        query_meta = query_meta or {}
        allowed = {doc["document_id"] for doc in self.filters(query_meta)}
        scores = self.bm25.get_scores(question.lower().split())
        sparse = sorted(
            ((self.doc_ids[i], float(scores[i])) for i in range(len(self.records)) if self.doc_ids[i] in allowed),
            key=lambda x: x[1],
            reverse=True,
        )[:k]
        dense_query = self.vectorizer.transform([question])
        dense_scores = cosine_similarity(dense_query, self.matrix).ravel()
        dense = sorted(
            ((self.doc_ids[i], float(dense_scores[i])) for i in range(len(self.records)) if self.doc_ids[i] in allowed),
            key=lambda x: x[1],
            reverse=True,
        )[:k]

        rrf: dict[str, float] = {}
        for rank, (doc_id, _) in enumerate(sparse, 1):
            rrf[doc_id] = rrf.get(doc_id, 0.0) + 1.0 / (60 + rank)
        for rank, (doc_id, _) in enumerate(dense, 1):
            rrf[doc_id] = rrf.get(doc_id, 0.0) + 1.0 / (60 + rank)
        hybrid = sorted(rrf.items(), key=lambda x: x[1], reverse=True)[:k]
        by_id = {doc["document_id"]: doc for doc in self.records}
        def format_results(rows):
            output = []
            for doc_id, score in rows:
                doc = by_id[doc_id]
                text = doc["text"]
                output.append({
                    "document_id": doc_id,
                    "title": doc["title"],
                    "court": doc.get("court"),
                    "decision_date": doc.get("decision_date"),
                    "document_type": doc["document_type"],
                    "score": round(score, 6),
                    "text": text[:1200],
                    "source_offset_start": 0,
                    "source_offset_end": min(1200, len(text)),
                })
            return output
        return {
            "sparse": format_results(sparse),
            "dense": format_results(dense),
            "hybrid": format_results(hybrid),
            "coverage": {"records": len(self.records), "words": sum(doc["word_count"] for doc in self.records)},
        }
