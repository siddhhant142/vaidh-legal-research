from __future__ import annotations

import json
from pathlib import Path

import joblib
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import classification_report, f1_score

ROOT=Path(__file__).resolve().parents[1]
labels=json.loads((ROOT/"data/meetings/label_schema.json").read_text(encoding="utf-8"))["labels"]
name_to_id={x["name"]:x["id"] for x in labels}

def load_split(split):
    rows=[json.loads(x) for x in (ROOT/f"data/meetings/{split}.jsonl").open("r",encoding="utf-8") if x.strip()]
    samples=[]
    for row in rows:
        source=ROOT/row["source_file"]
        text=source.read_text(encoding="utf-8")
        for span in row["spans"]:
            before=max(0,span["offset_start"]-350)
            context=text[before:span["offset_end"]]
            samples.append((context,span["label"]))
    return samples

train=load_split("train")
dev=load_split("dev")
public=load_split("public_eval")

vectorizer=TfidfVectorizer(ngram_range=(1,2),max_features=10000,sublinear_tf=True)
X=vectorizer.fit_transform([x for x,_ in train])
y=np.array([name_to_id[y] for _,y in train])

# Initial model: deterministic 12-head majority baseline. It has the same label mapping and span/context rule.
majority=int(np.bincount(y,minlength=12).argmax())
baseline_pred=np.full(len(public),majority,dtype=int)

model=LogisticRegression(max_iter=1000,random_state=42,class_weight="balanced")
model.fit(X,y)
public_X=vectorizer.transform([x for x,_ in public])
fine_pred=model.predict(public_X)
gold=np.array([name_to_id[y] for _,y in public])

report=f1_score(gold,baseline_pred,average="macro",labels=list(range(12)),zero_division=0)
fine_f1=f1_score(gold,fine_pred,average="macro",labels=list(range(12)),zero_division=0)
baseline_report=classification_report(gold,baseline_pred,labels=list(range(12)),target_names=[x["name"] for x in labels],zero_division=0,output_dict=True)
fine_report=classification_report(gold,fine_pred,labels=list(range(12)),target_names=[x["name"] for x in labels],zero_division=0,output_dict=True)

out=ROOT/"artifacts/models"; out.mkdir(parents=True,exist_ok=True)
joblib.dump(vectorizer,out/"meeting_vectorizer.joblib")
joblib.dump(model,out/"meeting_classifier.joblib")
pred_dir=ROOT/"outputs/predictions"; pred_dir.mkdir(parents=True,exist_ok=True)
rows=[json.loads(x) for x in (ROOT/"data/meetings/public_eval.jsonl").open("r",encoding="utf-8") if x.strip()]
public_predictions=[]
offset=0
for row in rows:
    source=ROOT/row["source_file"]; text=source.read_text(encoding="utf-8")
    for span in row["spans"]:
        public_predictions.append({"meeting_id":row["meeting_id"],"span_id":span["span_id"],"gold_label":span["label"],
                                   "baseline_label":int(baseline_pred[offset]),"fine_tuned_label":int(fine_pred[offset]),
                                   "text":span["text"],"offset_start":span["offset_start"],"offset_end":span["offset_end"]})
        offset+=1
(pred_dir/"meeting_public_eval_predictions.jsonl").write_text("\n".join(json.dumps(r,ensure_ascii=False) for r in public_predictions)+"\n",encoding="utf-8")

logs={"train_spans":len(train),"dev_spans":len(dev),"public_eval_spans":len(public),"baseline_macro_f1":report,
      "fine_tuned_macro_f1":fine_f1,"majority_baseline_label":labels[majority]["name"],
      "baseline_per_class":baseline_report,"fine_tuned_per_class":fine_report,
      "architecture":"TF-IDF ngrams + multinomial 12-label head; initial head is majority-only, fine-tuned LogisticRegression updates weights",
      "context_rule":"350 Unicode code points before span plus span text"}
(ROOT/"outputs/logs").mkdir(parents=True,exist_ok=True)
(ROOT/"outputs/logs/meeting_training.json").write_text(json.dumps(logs,indent=2,ensure_ascii=False),encoding="utf-8")
print(json.dumps({k:logs[k] for k in ("train_spans","dev_spans","public_eval_spans","baseline_macro_f1","fine_tuned_macro_f1")},indent=2))
