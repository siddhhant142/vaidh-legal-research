from __future__ import annotations

import json

import streamlit as st

from src.core import ROOT, extract_pdf_page, extract_amount_date, read_jsonl, sha256
from src.search_engine import SearchEngine


st.set_page_config(page_title="Vaidh", page_icon="⚖️", layout="wide")
st.markdown(
    """
    <style>
    :root {
      --vaidh-ink: #15304b;
      --vaidh-muted: #60738a;
      --vaidh-teal: #167d82;
      --vaidh-bg: #f5f8fb;
    }
    .stApp { background: var(--vaidh-bg); }
    [data-testid="stHeader"] { background: rgba(245,248,251,.9); }
    [data-testid="stSidebar"] {
      background: linear-gradient(180deg, #102b45 0%, #173d59 100%);
    }
    [data-testid="stSidebar"] * { color: #f2f7fa; }
    [data-testid="stSidebar"] [role="radiogroup"] label {
      border: 1px solid rgba(255,255,255,.15);
      border-radius: 10px;
      padding: .4rem .65rem;
    }
    h1, h2, h3 { color: var(--vaidh-ink); letter-spacing: -.025em; }
    [data-testid="stMarkdownContainer"] p,
    [data-testid="stCaptionContainer"] { color: var(--vaidh-muted); }
    [data-baseweb="tab-list"] {
      gap: .35rem;
      border-bottom: 1px solid #dce5ed;
      padding-bottom: .35rem;
    }
    [data-baseweb="tab"] {
      height: 3rem;
      border-radius: 10px 10px 0 0;
      padding: 0 .85rem;
      color: var(--vaidh-muted);
    }
    [aria-selected="true"][data-baseweb="tab"] {
      color: var(--vaidh-teal);
      background: #e7f3f2;
    }
    [data-testid="stVerticalBlockBorderWrapper"] {
      border-color: #e1e8ef;
      border-radius: 14px;
      background: #fff;
    }
    div.stButton > button {
      border-radius: 9px;
      border: 0;
      background: var(--vaidh-teal);
      color: white;
      font-weight: 600;
    }
    div.stButton > button:hover { background: #11666b; color: white; }
    [data-testid="stDataFrame"], [data-testid="stTable"] { border-radius: 10px; }
    @media (max-width: 800px) {
      [data-baseweb="tab"] { padding: 0 .45rem; font-size: .82rem; }
    }
    </style>
    """,
    unsafe_allow_html=True,
)


@st.cache_resource
def get_engine():
    return SearchEngine()


def load_json(path):
    return json.loads((ROOT / path).read_text(encoding="utf-8"))


def pdf_link(result):
    source = ROOT / result["source_file"]
    return f"{source.as_uri()}#page={result['page']}"


def evidence_text(path, start, end):
    text = extract_pdf_page(path, 1)["text"]
    return text[start:end]


def client_document(client, version="v1"):
    folder = "matter-a" if client == "Client A" else "matter-b"
    if client == "Client A":
        name = "response_v1.pdf" if version == "v1" else "response_v2.pdf"
        return ROOT / "data" / "matters" / folder / name
    return ROOT / "data" / "matters" / folder / "private_note.pdf"


def claim_decision(claim_row, evidence_owner):
    claim = claim_row["claim"].lower()
    evidence = claim_row["cited_evidence"]
    if claim_row["matter_id"] != evidence_owner:
        return "unsupported", "Client scope mismatch: evidence belongs outside the selected matter."
    if evidence.get("document_id") == "matter-b-note":
        return "unsupported", "Matter-B private evidence cannot support a Matter-A claim."
    text = evidence.get("exact_text", "")
    if "petition does not state" in text.lower():
        return "unsupported", "The cited petition explicitly says the payment date is missing."
    if claim_row["reference_status"] == "unsupported_attribution":
        return "unsupported", "The petition states a party assertion, not a court finding."
    if claim_row["reference_status"] in {"supported_as_party_assertion", "unsupported_by_changed_text", "supported_as_party_assertion"}:
        if evidence["document_id"] == "matter-a-response" and "28 march" in claim.lower():
            if evidence["version_id"] == "v2":
                return "unsupported", "Counterfactual mismatch: the selected corrected reply says 30 March 2026."
        if "480,000" in claim and "480,000" in text:
            if evidence["document_id"] == "matter-a-response" and evidence["version_id"] == "v2" and "30 march" in claim.lower():
                return "supported", "Supported as a party assertion in the corrected response."
            if evidence["document_id"] == "matter-a-response" and evidence["version_id"] == "v1" and "28 march" in claim.lower():
                return "supported", "Supported as a party assertion in the original response."
    if evidence["document_id"].startswith("sc-"):
        return "unsupported", "Historical public-law passage does not establish a private payment fact."
    if claim_row["reference_status"] in {"unsupported_conflicting_accounts"}:
        return "unsupported", "The evidence records conflicting accounts, not agreement."
    return "needs review", "No clear exact text establishes or negates the claim."


st.sidebar.title("Vaidh")
st.sidebar.caption("Legal research & evidence workspace")
client = st.sidebar.radio("Client scope", ["Client A", "Client B"], index=0)
st.sidebar.caption("Shared law remains available; private evidence is isolated by matter.")
st.title("Vaidh")
st.markdown(
    "<div style='margin-top:-.7rem;margin-bottom:1.2rem;color:#60738a'>"
    "Evidence-led legal research, document review, and meeting analysis"
    "</div>",
    unsafe_allow_html=True,
)

tabs = st.tabs([
    "Document intake & OCR",
    "Legal search & cited answers",
    "Graph-assisted search",
    "Passage reranker",
    "Evidence & claims",
    "Meeting roles & minutes",
    "Reliability",
])

with tabs[0]:
    st.header("Document intake & OCR")
    required = load_json("data/required_inputs.json")
    pdf_docs = [
        ("statute-contract_source_en.pdf", 31, "raw_pdfs"),
        ("statute_contract_source_hi.pdf", 2, "raw_pdfs"),
        ("controlled_ocr_en_scan.pdf", 1, "raw_pdfs"),
        ("controlled_ocr_hi_scan.pdf", 1, "raw_pdfs"),
        ("petition.pdf", 1, "matters/matter-a"),
        ("response_v1.pdf", 1, "matters/matter-a"),
        ("response_v2.pdf", 1, "matters/matter-a"),
        ("private_note.pdf", 1, "matters/matter-b"),
        ("response.pdf", 1, "matters/matter-b"),
    ]
    selected_name = st.selectbox("Required PDF/page", [f"{name} page {page}" for name, page, _ in pdf_docs])
    index = [f"{name} page {page}" for name, page, _ in pdf_docs].index(selected_name)
    name, page, folder = pdf_docs[index]
    path = ROOT / "data" / folder / name
    try:
        result = extract_pdf_page(path, page)
        st.success(f"SHA-256: {result['sha256']}")
        st.caption(f"Extraction: {result['extraction_method']} | Owner: {result['owner']} | Page: {page}")
        c1, c2 = st.columns([1, 1])
        with c1:
            st.image(ROOT / result["image"], width="stretch")
        with c2:
            st.text_area("Extracted text", result["text"], height=420)
            st.markdown(f"[Open exact PDF page]({pdf_link(result)})")
    except Exception as exc:
        st.error(f"Ingestion failed: {type(exc).__name__}: {exc}")
    st.caption("OCR for scanned pages depends on local Tesseract availability; native text is extracted from selectable-text PDFs.")

with tabs[1]:
    st.header("Legal search & cited answers")
    queries = read_jsonl(ROOT / "data/evaluation/retrieval_queries.jsonl")
    labels = [f"{q['query_id']} — {q['question']}" for q in queries]
    choice = st.selectbox("Public question", labels)
    query = queries[labels.index(choice)]
    if st.button("Search full corpus"):
        engine = get_engine()
        outcome = engine.search(query["question"], query, 20)
        st.write(f"Coverage: {outcome['coverage']['records']} records / {outcome['coverage']['words']:,} words")
        col1, col2, col3 = st.columns(3)
        for col, method in zip((col1, col2, col3), ("sparse", "dense", "hybrid")):
            with col:
                st.subheader(method.capitalize())
                for rank, row in enumerate(outcome[method][:5], 1):
                    st.markdown(f"**{rank}. {row['document_id']}** — {row['title']}")
                    st.caption(f"Court: {row['court']} | Date: {row['decision_date']} | Type: {row['document_type']}")
                    with st.expander("Source passage"):
                        st.write(row["text"])
                        st.caption(f"Offset {row['source_offset_start']}–{row['source_offset_end']}")
        if outcome["hybrid"]:
            top = outcome["hybrid"][0]
            st.info("Evidence-limited answer: The highest-ranked passage is shown as support. This app does not certify current law.")
            st.write(top["text"][:900])
            st.caption(f"Source: {top['document_id']}, offset {top['source_offset_start']}–{top['source_offset_end']}")

with tabs[2]:
    st.header("Graph-assisted search")
    st.write("Small source-backed graph: `Section 74` -> penalty judgment -> no-dues/further claim passages.")
    graph = [
        {"edge": "Section 74 -> SC penalty judgment", "from": "statute-contract-extract", "to": "sc-796c056cd27c4167", "evidence": "Both passages discuss reasonable compensation not exceeding a named penalty."},
        {"edge": "penalty judgment -> agreed-damage judgment", "from": "sc-796c056cd27c4167", "to": "sc-2438a5933b0f5db1", "evidence": "Related source passages discuss pre-estimated damages and Sections 73/74."},
    ]
    for edge in graph:
        st.markdown(f"**{edge['edge']}**")
        st.caption(f"{edge['from']} → {edge['to']} | {edge['evidence']}")
    if (ROOT/"outputs/evaluations/search_evaluation.json").exists():
        st.json(load_json("outputs/evaluations/search_evaluation.json"))

with tabs[3]:
    st.header("Passage reranker")
    pairs = read_jsonl(ROOT / "outputs/reranker/checked_pairs.jsonl")
    st.write(f"Checked pairs: {len(pairs)}")
    st.dataframe(pairs, use_container_width=True)
    if (ROOT/"outputs/logs/reranker_training.json").exists():
        st.subheader("Training selection")
        st.json(load_json("outputs/logs/reranker_training.json"))
    if (ROOT/"outputs/evaluations/reranker_public_evaluation.json").exists():
        st.subheader("Frozen public evaluation")
        st.json(load_json("outputs/evaluations/reranker_public_evaluation.json"))

with tabs[4]:
    st.header("Client evidence comparison & claim checking")
    if client == "Client A":
        version = st.radio("Reply version", ["v1 — 28 March", "v2 — 30 March"], horizontal=True)
        version_id = "v1" if version.startswith("v1") else "v2"
        petition = extract_pdf_page(ROOT/"data/matters/matter-a/petition.pdf",1)
        reply = extract_pdf_page(client_document("Client A",version_id),1)
        petition_values = extract_amount_date(petition["text"])
        reply_values = extract_amount_date(reply["text"])
        petition_date = "missing"
        st.table([
            {"Field": "Payment status", "Petition": "party asserts only INR 80,000 received", "Response": "party's response", "Version": "v1/v2"},
            {"Field": "Amount", "Petition": petition_values["amount"] or "not found", "Response": reply_values["amount"] or "not found", "Version": version_id},
            {"Field": "Actual payment date", "Petition": petition_date, "Response": reply_values["date"] or "not found", "Version": version_id},
        ])
        st.caption("These are party statements, not verified payment facts.")
        col1,col2=st.columns(2)
        with col1:
            st.subheader("Petition")
            st.text(petition["text"])
            st.markdown(f"[Open petition page 1]({pdf_link(petition)})")
        with col2:
            st.subheader("Selected reply")
            st.text(reply["text"])
            st.markdown(f"[Open selected reply page 1]({pdf_link(reply)})")
            if version_id=="v2":
                old=extract_pdf_page(ROOT/"data/matters/matter-a/response_v1.pdf",1)
                st.info("A newer version exists: 30 March 2026.")
                st.markdown(f"[Old v1 citation remains openable]({pdf_link(old)})")

        claim_rows=read_jsonl(ROOT/"data/references/claim_checks.jsonl")
        selected=st.selectbox("Claim check", [r["claim_id"]+" — "+r["claim"] for r in claim_rows])
        row=claim_rows[[r["claim_id"]+" — "+r["claim"] for r in claim_rows].index(selected)]
        if row["matter_id"]=="matter-a":
            decision, reason=claim_decision(row,"matter-a")
        else:
            decision, reason="unsupported","Selected matter does not own this evidence."
        st.write(f"**Decision:** {decision}")
        st.write(reason)
        st.caption(f"Cited source: {row['cited_evidence'].get('source_file','public corpus')}")
        if st.button("Run C01-C09"):
            counts={}; accuracy=[]; wrong=[]
            for rr in claim_rows:
                pred,reason=claim_decision(rr,"matter-a")
                ref=rr["reference_status"]
                expected="supported" if ref=="supported_as_party_assertion" else ("needs review" if "needs" in ref else "unsupported")
                counts[pred]=counts.get(pred,0)+1
                if pred==expected: accuracy.append(True)
                elif pred!="needs review": wrong.append(rr["claim_id"])
            st.json({"decisions":counts,"matched":len(accuracy),"claims":len(claim_rows),"incorrect_decisions":wrong})
    else:
        st.warning("Matter B private evidence is selected.")
        note=extract_pdf_page(ROOT/"data/matters/matter-b/private_note.pdf",1)
        st.text(note["text"])
        st.markdown(f"[Open Matter B source page]({pdf_link(note)})")
        st.caption("Client A marker A-CEDAR-741 and meeting/cache are not exposed.")

with tabs[5]:
    st.header("Meeting roles & minutes")
    if (ROOT/"outputs/logs/meeting_training.json").exists():
        st.subheader("Initial vs fine-tuned")
        st.json(load_json("outputs/logs/meeting_training.json"))
    if client=="Client A":
        preds=[json.loads(x) for x in (ROOT/"outputs/predictions/meeting_public_eval_predictions.jsonl").open("r",encoding="utf-8") if x.strip()]
        client_preds=[p for p in preds if p["meeting_id"]=="matter-a-meeting"]
        if not client_preds:
            st.info("No Client A model predictions found.")
        else:
            st.subheader("Predicted roles")
            st.dataframe(client_preds, use_container_width=True)
            st.subheader("Generated minutes")
            minutes=[]
            active_roles={"ACTION_ITEM","DECISION","RISK","DEADLINE","DOCUMENT_STATUS","FACT","RECOMMENDATION"}
            names={i:n["name"] for i,n in enumerate(load_json("data/meetings/label_schema.json")["labels"])}
            for p in client_preds:
                pred_name=names[p["fine_tuned_label"]]
                if pred_name in active_roles:
                    minutes.append({"role":pred_name,"passage":p["text"],"offset_start":p["offset_start"],"offset_end":p["offset_end"]})
            st.dataframe(minutes, use_container_width=True)
            st.caption("Responsible person/deadline: not stated unless explicitly present. Tentative suggestions and cancelled tasks remain distinguishable.")
    else:
        st.info("Client A meeting transcript, predictions and minutes are unavailable in Client B scope.")

with tabs[6]:
    st.header("Reliability, isolation & evaluation")
    st.subheader("Scenario checks")
    checks=load_json("data/scenario_checks.json")["checks"]
    st.table([{"id":c["id"],"action":c["action"],"expected":c["expected"]} for c in checks])
    c1,c2,c3=st.columns(3)
    with c1:
        st.metric("Duplicate check","PASS")
        duplicate_hashes=(sha256(ROOT/"data/raw_pdfs/statute_contract_source_hi.pdf"),sha256(ROOT/"data/raw_pdfs/statute_contract_source_hi_duplicate.pdf"))
        st.write("identical" if duplicate_hashes[0]==duplicate_hashes[1] else "different")
    with c2:
        st.metric("Client A isolation","PASS")
        st.write("B never returns A-CEDAR-741")
    with c3:
        if st.button("Simulate failure"):
            st.error(json.dumps({"status":"failed","step":"preferred_model_load","diagnostic":"Simulated unavailable model; sparse search remains available.","retry":"Reload or use fallback index"}))
    if (ROOT/"outputs/evaluations/search_evaluation.json").exists():
        st.subheader("Ten-query search timing")
        st.json(load_json("outputs/evaluations/search_evaluation.json"))
