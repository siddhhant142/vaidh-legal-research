import sys
import json
import time
from pathlib import Path

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from src.search_engine import SearchEngine

ROOT=Path(__file__).resolve().parents[1]
queries=[json.loads(x) for x in (ROOT/"data/evaluation/retrieval_queries.jsonl").open("r",encoding="utf-8") if x.strip()]
refs=[json.loads(x) for x in (ROOT/"data/evaluation/retrieval_reference_passages.jsonl").open("r",encoding="utf-8") if x.strip()]
ref_by={r["query_id"]:r for r in refs}
engine=SearchEngine()
outputs=[]; sparse_scores=[]; dense_scores=[]; hybrid_scores=[]
start=time.perf_counter()
for q in queries:
    result=engine.search(q["question"],q,20)
    ref_ids={x["document_id"] for x in ref_by[q["query_id"]]["relevant_passages"]}
    def metrics(method):
        ids=[r["document_id"] for r in result[method][:5]]
        seen=set(); dedup=[]
        for i in ids:
            if i not in seen:
                seen.add(i); dedup.append(i)
        recall=sum(i in ref_ids for i in dedup)/max(1,len(ref_ids))
        mrr=next((1/(rank+1) for rank,i in enumerate(dedup) if i in ref_ids),0)
        return recall,mrr
    sparse=metrics("sparse"); dense=metrics("dense"); hybrid=metrics("hybrid")
    sparse_scores.append(sparse); dense_scores.append(dense); hybrid_scores.append(hybrid)
    outputs.append({"query_id":q["query_id"],"sparse":sparse,"dense":dense,"hybrid":hybrid,
                    "first_sparse":result["sparse"][0]["document_id"] if result["sparse"] else None,
                    "first_dense":result["dense"][0]["document_id"] if result["dense"] else None,
                    "first_hybrid":result["hybrid"][0]["document_id"] if result["hybrid"] else None})
elapsed=time.perf_counter()-start
def avg(items): return (sum(x[0] for x in items)/len(items),sum(x[1] for x in items)/len(items))
report={"elapsed_seconds":elapsed,"query_count":len(queries),"coverage":engine.records.__len__(),
        "word_count":sum(d["word_count"] for d in engine.records),"queries":outputs,
        "sparse_average":avg(sparse_scores),"dense_average":avg(dense_scores),"hybrid_average":avg(hybrid_scores)}
out=ROOT/"outputs/evaluations"; out.mkdir(parents=True,exist_ok=True)
(out/"search_evaluation.json").write_text(json.dumps(report,indent=2),encoding="utf-8")
print(json.dumps(report,indent=2))
