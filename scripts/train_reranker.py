from __future__ import annotations

import json
from pathlib import Path

import joblib
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression

ROOT = Path(__file__).resolve().parents[1]
rows = [json.loads(x) for x in (ROOT/"outputs/reranker/checked_pairs.jsonl").open("r",encoding="utf-8") if x.strip()]
train = [r for r in rows if r["split"]=="train"]
val = [r for r in rows if r["split"]=="validation"]

def train_config(max_features, name):
    vectorizer = TfidfVectorizer(ngram_range=(1,2), max_features=max_features, sublinear_tf=True)
    X = vectorizer.fit_transform([r["question"]+" "+r["passage"] for r in train])
    y = [r["label"] for r in train]
    model = LogisticRegression(max_iter=1000, random_state=42, class_weight="balanced")
    model.fit(X,y)
    val_X = vectorizer.transform([r["question"]+" "+r["passage"] for r in val])
    scores = model.predict_proba(val_X)[:,1]
    mrrs=[]
    for qid in sorted(set(r["question_id"] for r in val)):
        idx=[i for i,r in enumerate(val) if r["question_id"]==qid]
        ranked=sorted(idx,key=lambda i:scores[i],reverse=True)
        rr=next((1/(rank+1) for rank,i in enumerate(ranked) if val[i]["label"]==1),0)
        mrrs.append(rr)
    return sum(mrrs)/len(mrrs), vectorizer, model

baseline_mrr, base_vec, base_model = train_config(2000,"unigram_bigram")
ablation_mrr, abl_vec, abl_model = train_config(500,"ablation_500")
preferred = "baseline_2000" if baseline_mrr >= ablation_mrr else "ablation_500"
model_out=ROOT/"artifacts/models"
model_out.mkdir(parents=True,exist_ok=True)
joblib.dump(base_vec,model_out/"reranker_baseline_vectorizer.joblib")
joblib.dump(base_model,model_out/"reranker_baseline.joblib")
joblib.dump(abl_vec,model_out/"reranker_ablation_vectorizer.joblib")
joblib.dump(abl_model,model_out/"reranker_ablation.joblib")
log={"baseline_validation_mrr":baseline_mrr,"ablation_validation_mrr":ablation_mrr,"preferred":preferred,
     "train_rows":len(train),"validation_rows":len(val),"ablation":"max_features 2000 -> 500"}
(ROOT/"outputs/logs").mkdir(parents=True,exist_ok=True)
(ROOT/"outputs/logs/reranker_training.json").write_text(json.dumps(log,indent=2),encoding="utf-8")
print(json.dumps(log,indent=2))
