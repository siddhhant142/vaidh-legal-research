import sys
import json
from pathlib import Path
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from src.core import ROOT, extract_pdf_page, sha256

targets=[
("data/raw_pdfs/statute-contract_source_en.pdf",31),
("data/raw_pdfs/statute_contract_source_hi.pdf",2),
("data/raw_pdfs/controlled_ocr_en_scan.pdf",1),
("data/raw_pdfs/controlled_ocr_hi_scan.pdf",1),
("data/matters/matter-a/petition.pdf",1),
("data/matters/matter-a/response_v1.pdf",1),
("data/matters/matter-a/response_v2.pdf",1),
("data/matters/matter-b/private_note.pdf",1),
("data/matters/matter-b/response.pdf",1),
]
registry=[]
for rel,page in targets:
    path=ROOT/rel
    item=extract_pdf_page(path,page)
    item["version_id"]="v1" if "response_v1" in rel or "petition" in rel or "private_note" in rel or "response.pdf" in rel or "statute" in rel or "controlled" in rel else "v2"
    registry.append(item)
duplicate_a=sha256(ROOT/"data/raw_pdfs/statute_contract_source_hi.pdf")
duplicate_b=sha256(ROOT/"data/raw_pdfs/statute_contract_source_hi_duplicate.pdf")
out=ROOT/"outputs"/"ingestion"; out.mkdir(parents=True,exist_ok=True)
(out/"file_registry.json").write_text(json.dumps({"files":registry,"duplicate_alias":{"same_bytes":duplicate_a==duplicate_b,"sha256":duplicate_a,"files":["data/raw_pdfs/statute_contract_source_hi.pdf","data/raw_pdfs/statute_contract_source_hi_duplicate.pdf"]}},indent=2,ensure_ascii=False),encoding="utf-8")
print(f"Prepared {len(registry)} required pages; duplicate={duplicate_a==duplicate_b}")
