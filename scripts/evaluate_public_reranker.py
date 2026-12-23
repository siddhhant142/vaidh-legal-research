import sys
import json
from pathlib import Path
import joblib
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from src.search_engine import SearchEngine

ROOT=Path(__file__).resolve().parents[1]
engine=SearchEngine()
queries=[json.loads(x) for x in (ROOT/"data/evaluation/retrieval_queries.jsonl").open("r",encoding="utf-8") if x.strip()]
refs={r["query_id"]:r for r in (json.loads(x) for x in (ROOT/"data/evaluation/retrieval_reference_passages.jsonl").open("r",encoding="utf-8") if x.strip())}
models=ROOT/"artifacts/models"
vec=joblib.load(models/"reranker_baseline_vectorizer.joblib")
model=joblib.load(models/"reranker_baseline.joblib")
results=[]
for q in queries:
    pool=engine.search(q["question"],q,20)["hybrid"]
    text=[q["question"]+" "+r["text"] for r in pool]
    scores=model.predict_proba(vec.transform(text))[:,1]
    reranked=[row for row, _ in sorted(zip(pool,scores),key=lambda x:x[1],reverse=True)]
    positive={r["document_id"] for r in refs[q["query_id"]]["relevant_passages"]}
    def metrics(rows):
        ids=[]; seen=set()
        for r in rows[:5]:
            if r["document_id"] not in seen:
                seen.add(r["document_id"]);ids.append(r["document_id"])
        recall=sum(i in positive for i in ids)/len(positive)
        mrr=next((1/(i+1) for i,x in enumerate(ids) if x in positive),0)
        return recall,mrr
    hy=metrics(pool); rr=metrics(reranked)
    results.append({"query_id":q["query_id"],"hybrid_recall_mrr":hy,"reranked_recall_mrr":rr,
                    "hybrid_order":[r["document_id"] for r in pool[:5]],
                    "reranked_order":[r["document_id"] for r in reranked[:5]]})
out=ROOT/"outputs/evaluations"; out.mkdir(parents=True,exist_ok=True)
report={"results":results,"hybrid_average_recall":sum(r["hybrid_recall_mrr"][0] for r in results)/len(results),
        "hybrid_average_mrr":sum(r["hybrid_recall_mrr"][1] for r in results)/len(results),
        "reranked_average_recall":sum(r["reranked_recall_mrr"][0] for r in results)/len(results),
        "reranked_average_mrr":sum(r["reranked_recall_mrr"][1] for r in results)/len(results)}
(out/"reranker_public_evaluation.json").write_text(json.dumps(report,indent=2),encoding="utf-8")
print(json.dumps(report,indent=2))
