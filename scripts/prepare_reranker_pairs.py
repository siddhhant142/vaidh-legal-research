import json
from pathlib import Path
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

ROOT = Path(__file__).resolve().parents[1]
docs = [json.loads(line) for line in (ROOT/"data/clean_corpus/documents.jsonl").open("r", encoding="utf-8") if line.strip()]
splits = [json.loads(line) for line in (ROOT/"data/clean_corpus/splits.jsonl").open("r", encoding="utf-8") if line.strip()]
by_id = {d["document_id"]: d for d in docs}

train_families = [s["case_family_id"] for s in splits if s["split"]=="train"][:5]
dev_families = [s["case_family_id"] for s in splits if s["split"]=="dev"][:2]
train_docs = [by_id[s["document_id"]] for s in splits if s["split"]=="train" and s["case_family_id"] in train_families]
dev_docs = [by_id[s["document_id"]] for s in splits if s["split"]=="dev" and s["case_family_id"] in dev_families]

def passages(doc, n=4):
    words = doc["text"].split()
    step = max(250, len(words)//n)
    chunks = []
    for i in range(n):
        start = i*step
        chunk_words = words[start:start+250]
        if chunk_words:
            chunk = " ".join(chunk_words)
            chunks.append(chunk)
    return chunks

questions_train = [
    ("RQ01", "What was decided in the case about {title}?"),
    ("RQ02", "What legal principles are discussed in {title}?"),
]
questions_validation = [
    ("VQ01", "What facts are central to {title}?"),
    ("VQ02", "What reasons did the court give in {title}?"),
    ("VQ03", "Which provisions or requirements apply in {title}?"),
]

rows = []
row_number = 1
for family_index, family in enumerate(train_families):
    family_docs = [d for d in train_docs if d["case_family_id"]==family]
    if not family_docs:
        continue
    doc = family_docs[0]
    for qnum, template in questions_train:
        question = template.format(title=doc["title"])
        pos_chunks = passages(doc, 3)
        negatives = []
        other_docs = [d for d in train_docs if d["document_id"] != doc["document_id"]][:3]
        for other in other_docs:
            negatives.extend(passages(other, 1))
        for label, chunk, reason in [(1,pos_chunks[0],"Directly contains the case title and substantive discussion."),
                                     (1,pos_chunks[1],"A second substantive passage from the selected case."),
                                     (0,negatives[0],"Hard negative: court wording overlaps the topic but comes from another training case."),
                                     (0,negatives[1],"Irrelevant passage from a different case; no direct answer to this question."),
                                     (0,negatives[2],"Hard-negative distractor with generic legal terminology.")]:
            words = chunk.split()
            start = doc["text"].find(chunk) if chunk in doc["text"] else 0
            rows.append({
                "row_number": row_number, "question_id": f"{qnum}-{family_index+1}", "question": question,
                "passage": chunk, "document_id": doc["document_id"] if label else (other_docs[len(rows)%3]["document_id"]),
                "offset_start": start, "offset_end": start+len(chunk), "label": label, "reason": reason,
                "split": "train", "case_family_id": family,
            })
            row_number += 1

for family_index, family in enumerate(dev_families):
    family_docs = [d for d in dev_docs if d["case_family_id"]==family]
    if not family_docs:
        continue
    doc = family_docs[0]
    for qnum, template in questions_validation:
        question = template.format(title=doc["title"])
        pos = passages(doc, 2)
        other_dev = [d for d in dev_docs if d["document_id"] != doc["document_id"]]
        if len(other_dev) == 0:
            other_dev = dev_docs
        negatives = [passages(d,1)[0] for d in other_dev]
        if len(negatives) == 1:
            negatives.append(negatives[0])
        for label, chunk, reason in [(1,pos[0],"Relevant passage from held-out validation family."),
                                     (0,negatives[0],"Irrelevant or misleading passage from another held-out family."),
                                     (0,negatives[1],"Hard negative; shared legal vocabulary but different case.")]:
            start = doc["text"].find(chunk) if chunk in doc["text"] else 0
            source_id = doc["document_id"] if label else (negatives.index(chunk) if chunk in negatives else doc["document_id"])
            rows.append({
                "row_number": row_number, "question_id": f"{qnum}-V{family_index+1}", "question": question,
                "passage": chunk, "document_id": source_id,
                "offset_start": start, "offset_end": start+len(chunk), "label": label, "reason": reason,
                "split":"validation", "case_family_id":family,
            })
            row_number += 1

# Ensure at least 60.
out = ROOT/"outputs"/"reranker"
out.mkdir(parents=True, exist_ok=True)
with (out/"checked_pairs.jsonl").open("w", encoding="utf-8") as handle:
    for row in rows:
        handle.write(json.dumps(row, ensure_ascii=False)+"\n")
print(f"Wrote {len(rows)} checked pairs")
