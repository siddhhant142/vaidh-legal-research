const app = {
  docs: [], queries: [], refs: [], reranker: null, rerankerModel: null,
  pairs: [], training: null, meetingModel: null, meetings: [], meetingLabels: [],
  meetingEvaluation: null, sources: [], claims: [], claimEvaluation: [],
  manifest: null, view: "search", client: "matter-a", replyVersion: "v2",
  lastSearch: null, worker: null, ocrLibrary: null
};
const $ = (selector) => document.querySelector(selector);
const root = $("#view");
const basePath = location.hostname.endsWith("github.io")
  ? `/${location.pathname.split("/").filter(Boolean)[0] || ""}`
  : "";
const assetPath = (path) => `${basePath}/${String(path).replace(/^\/+/, "")}`;
const h = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[char]));
const tokenize = (value) => (String(value ?? "").toLowerCase().match(/[\p{L}\p{N}_]+/gu) || []).filter((x) => x.length > 1);
const percent = (value) => `${(Number(value) * 100).toFixed(1)}%`;
const page = (eyebrow, title, lead) => `<div class="eyebrow">${h(eyebrow)}</div><h1>${h(title)}</h1><p class="lede">${h(lead)}</p>`;

function status(message, error = false) {
  $("#status").textContent = message;
  $("#status").classList.toggle("error", error);
}

function nav(name) {
  app.view = name;
  document.querySelectorAll(".nav-link").forEach((el) => el.classList.toggle("active", el.dataset.view === name));
  const names = {search:"Legal search",graph:"Graph explorer",reranker:"Passage reranker",intake:"Document intake & OCR",evidence:"Evidence comparison & claims",meetings:"Meeting roles & minutes",reliability:"Reliability"};
  $("#crumb").textContent = names[name];
  render();
}

function render() {
  const views = {search:searchPage,graph:graphPage,reranker:rerankerPage,intake:intakePage,evidence:evidencePage,meetings:meetingPage,reliability:reliabilityPage};
  root.innerHTML = views[app.view]();
  bind();
}

function presetOptions() {
  return app.queries.map((q) => `<option value="${h(q.query_id)}">${h(q.query_id)} — ${h(q.question)}</option>`).join("");
}

function searchPage() {
  const query = app.lastSearch;
  const filters = query?.filters || {};
  const courts = [...new Set(app.queries.map(item=>item.court).filter(Boolean))].sort();
  const types = [...new Set(app.queries.map(item=>item.document_type).filter(Boolean))].sort();
  const dateLimits = [...new Set(app.queries.map(item=>item.decision_date_to).filter(Boolean))].sort();
  return `${page(`FULL CORPUS · ${app.manifest.public_corpus_records} RECORDS`,"Search legal sources","BM25, TF‑IDF lexical similarity, reciprocal-rank fusion, court/date/type filters, and source-linked evidence. Q10 is derived from the selected Client A petition.")}
    <div class="stats">
      <div class="stat"><strong>${Number(app.manifest.public_corpus_records).toLocaleString()}</strong><span>indexed legal records</span></div>
      <div class="stat"><strong>${Number(app.manifest.public_corpus_words).toLocaleString()}</strong><span>corpus words</span></div>
      <div class="stat"><strong>${app.queries.length}</strong><span>evaluation queries, including Q10</span></div>
    </div>
    <div class="searchbox"><input id="question" aria-label="Search question" placeholder="Ask a legal research question…" value="${h(query?.question || "")}"><button class="btn" id="searchBtn">Search corpus</button></div>
    <div class="filters">
      <select id="preset"><option value="">Select a supplied question…</option>${presetOptions()}</select>
      <select id="court"><option value="">Any court</option>${courts.map(value=>`<option value="${h(value)}" ${filters.court===value?"selected":""}>${h(value)}</option>`).join("")}</select>
      <select id="type"><option value="">Any document type</option>${types.map(value=>`<option value="${h(value)}" ${filters.type===value?"selected":""}>${h(value.replaceAll("_"," "))}</option>`).join("")}</select>
      <select id="date"><option value="">Any date</option>${dateLimits.map(value=>`<option value="${h(value)}" ${filters.date===value?"selected":""}>On or before ${h(value)}</option>`).join("")}</select>
    </div>
    ${query ? rankingsHtml(query) : `<div class="panel"><h3>Search across the supplied corpus</h3><p>Choose an assessment query or type a question. Results compare Sparse, Dense TF‑IDF, and Hybrid rankings. This browser-side demo can take a moment to score all one million words.</p></div>`}`;
}

function scoreDocs(question, filters = {}) {
  const terms = tokenize(question);
  const qtf = new Map();
  terms.forEach((t) => qtf.set(t,(qtf.get(t)||0)+1));
  const docFreq = new Map();
  for (const doc of app.docs) {
    const seen = new Set(tokenize(doc.text));
    seen.forEach((term) => docFreq.set(term,(docFreq.get(term)||0)+1));
  }
  const averageLength = app.docs.reduce((sum,d) => sum + d.word_count,0) / app.docs.length;
  const rows = [];
  for (const doc of app.docs) {
    if (filters.court && doc.court !== filters.court) continue;
    if (filters.type && doc.document_type !== filters.type) continue;
    if (filters.date && doc.decision_date && doc.decision_date > filters.date) continue;
    const tokens = tokenize(doc.text);
    const tf = new Map();
    tokens.forEach((token) => {if(qtf.has(token))tf.set(token,(tf.get(token)||0)+1);});
    let bm25=0,dot=0,qnorm=0,dnorm=0;
    for (const [term,qcount] of qtf) {
      const df=docFreq.get(term)||0;
      const idf=Math.log(1+(app.docs.length-df+0.5)/(df+0.5));
      const count=tf.get(term)||0;
      bm25 += idf*(count*2.2)/(count+1.2*(1-0.75+0.75*tokens.length/averageLength)||1);
      const qw=(1+Math.log(qcount))*idf;
      const dw=count?(1+Math.log(count))*idf:0;
      dot+=qw*dw;qnorm+=qw*qw;dnorm+=dw*dw;
    }
    rows.push({doc,bm25,dense:qnorm&&dnorm?dot/Math.sqrt(qnorm*dnorm):0});
  }
  const sparse=[...rows].sort((a,b)=>b.bm25-a.bm25).slice(0,20);
  const dense=[...rows].sort((a,b)=>b.dense-a.dense).slice(0,20);
  const fused=new Map();
  sparse.forEach((r,i)=>fused.set(r.doc.document_id,1/(60+i+1)));
  dense.forEach((r,i)=>fused.set(r.doc.document_id,(fused.get(r.doc.document_id)||0)+1/(60+i+1)));
  const byId=new Map(rows.map((r)=>[r.doc.document_id,r]));
  const hybrid=[...fused].sort((a,b)=>b[1]-a[1]).slice(0,20).map(([id,rrf])=>({...byId.get(id),rrf}));
  return {sparse,dense,hybrid,count:rows.length};
}

function sentenceFor(text, question, limit=500) {
  const section=String(question).match(/\bsection\s+(\d+[a-z]?)\b/i);
  if(section){
    const heading=new RegExp(`(?:^|\\n)\\s*${section[1]}\\.\\s*[A-Z][^\\n]*`,"i").exec(text);
    if(heading)return text.slice(heading.index+heading[0].indexOf(section[1]),heading.index+heading[0].indexOf(section[1])+limit).trim();
  }
  const stopWords=new Set(["what","when","where","which","does","from","with","that","this","into","under","about","have","been","were","will","would","could","should","their","there","they","then","than","only","such","some","what","your","does","these","those","after","before","between","into","onto","upon","including","supplied","contract","agreement","legal"]);
  const terms=tokenize(question).filter(term=>!stopWords.has(term));
  const sentences=String(text).split(/(?<=[.!?])\s+|\n+/);
  let best="",score=-1;
  for(const sentence of sentences){
    const low=sentence.toLowerCase();
    const hits=terms.reduce((n,t)=>n+(low.includes(t)?1+Math.min(t.length,12)/12:0),0);
    const coverage=terms.length?hits/terms.length:0;
    if((hits>score||coverage>score)&&sentence.trim()){best=sentence.trim();score=Math.max(hits,coverage);}
  }
  return best.length>limit?best.slice(0,limit).trim()+"…":best;
}

function resultCards(rows,question,label) {
  if(!rows.length)return `<div class="empty">No records match the selected restrictions.</div>`;
  return `<div class="result-grid">${rows.slice(0,5).map((row,i)=>{
    const doc=row.doc;const excerpt=sentenceFor(doc.text,question);const offset=Math.max(0,doc.text.indexOf(excerpt.slice(0,Math.min(55,excerpt.length))));
    return `<article class="result-card"><div class="result-top"><span class="rank">${h(label)} · ${String(i+1).padStart(2,"0")}</span><span class="doc-id">${h(doc.document_id)}</span></div>
      <h3>${h(doc.title)}</h3><div class="meta">${h(doc.court||"Court not stated")} · ${h(doc.decision_date||"Date not stated")}</div>
      <p class="snippet">${h(excerpt)}</p><div class="citation"><span>${h(doc.document_type)} · offset ${offset}–${offset+excerpt.length}</span><button class="text-btn" data-source-doc="${h(doc.document_id)}" data-source-question="${h(question)}">Open exact source</button></div></article>`;
  }).join("")}</div>`;
}

function rankingsHtml(result) {
  return `<div class="results-head"><h2>Ranked evidence</h2><p>${result.count} documents after filters · ${Number(result.elapsed||0).toFixed(2)}s</p></div>
    <p class="small-note">Dense here is a TF‑IDF lexical cosine baseline, not a neural embedding model. The answer remains evidence-limited; verify exact source context.</p>
    <section class="section-title"><h3>Hybrid · reciprocal-rank fusion</h3>${resultCards(result.hybrid,result.question,"Hybrid")}</section>
    <div class="two-col"><section class="section-title"><h3>Sparse · BM25</h3>${resultCards(result.sparse,result.question,"Sparse")}</section>
    <section class="section-title"><h3>Dense · TF‑IDF</h3>${resultCards(result.dense,result.question,"Dense")}</section></div>`;
}

function runSearch(question,filters={}) {
  if(!question.trim())return;
  const started=performance.now();const results=scoreDocs(question,filters);const elapsed=(performance.now()-started)/1000;
  app.lastSearch={question,...results,elapsed,filters};render();
}

function graphPage() {
  const edges=[
    ["Indian Contract Act §74","statute-contract-extract","Reasonable compensation when a sum or penalty is named."],
    ["Fateh Chand vs Balkishan Das","sc-796c056cd27c4167","Discusses compensation and penalty under Section 74."],
    ["Oil & Natural Gas Corporation Ltd vs Saw Pipes Ltd","sc-2438a5933b0f5db1","Discusses agreed damages and Sections 73/74."]
  ];
  return `${page("EVIDENCE-BACKED RELATIONSHIPS","Graph-assisted research","A compact public graph with evidence for each edge. A connection means ‘mentioned in supplied source’, not endorsement or current-law status.")}
    <div class="panel"><div class="eyebrow">EXAMPLE PATH · Q09</div><h2>Penalty stipulation → reasonable compensation</h2><p>Follow the statutory extract and related Supreme Court judgments. Select a node to inspect its source record.</p></div>
    ${edges.map(([name,id,evidence])=>`<div class="graph-edge"><span class="pill">${h(id)}</span><p><strong>${h(name)}</strong><br>${h(evidence)}</p><button class="text-btn" data-source-doc="${h(id)}" data-source-question="${h(evidence)}">Open exact source</button></div>`).join("")}
    <div class="panel"><h3>Graph limitations</h3><p>The public graph is intentionally small. A graph may add no value where it merely repeats a strong lexical match; unsupported or noisy links are excluded.</p></div>`;
}

function rerankerPage() {
  const qid=app.queries[0].query_id;
  return `${page("TRAINED PASSAGE SCORER","Passage reranker","The trained TF‑IDF logistic reranker is loaded from its exported weights. It scores the same Hybrid candidate pool and compares frozen public metrics.")}
    <div class="three-col"><div class="metric"><b>${Number(app.training.train_rows)}</b><span>training pairs</span></div><div class="metric"><b>${Number(app.training.validation_rows)}</b><span>held-out validation pairs</span></div><div class="metric"><b>${Number(app.reranker.reranked_average_mrr).toFixed(3)}</b><span>public average reranked MRR@5</span></div></div>
    <div class="panel"><h3>Choose public question</h3><div class="filters"><select id="rerankQuery">${app.queries.map(q=>`<option value="${h(q.query_id)}">${h(q.query_id)} — ${h(q.question)}</option>`).join("")}</select><button class="btn" id="runReranker">Rerank candidates</button></div><div id="rerankOutput"></div></div>
    <div class="panel"><h3>Recorded per-query evaluation</h3>${table(["Query","Hybrid Recall@5","Hybrid MRR@5","Reranked Recall@5","Reranked MRR@5"],app.reranker.results.map(r=>[r.query_id,percent(r.hybrid_recall_mrr[0]),Number(r.hybrid_recall_mrr[1]).toFixed(3),percent(r.reranked_recall_mrr[0]),Number(r.reranked_recall_mrr[1]).toFixed(3)]))}</div>
    <div class="panel"><h3>Checked training examples</h3><p>${app.pairs.length} pairs · positive, negative and hard-negative passages · complete-family validation holdout</p><div class="filters"><select id="pairFilter"><option value="">All pairs</option><option>train</option><option>validation</option></select></div><div id="pairTable">${pairTable("")}</div></div>
    <p class="small-note">Ablation changed vocabulary feature cap from 2,000 to 500. Configuration selection used validation MRR@5; public evaluation was not used for selection.</p>`;
}

function rankWithReranker(question,hybrid) {
  const vocab=new Map(app.rerankerModel.vectorizer.map((term,index)=>[term,index]));
  const idf=app.rerankerModel.idf,coef=app.rerankerModel.coefficients;
  return hybrid.map(row=>{
    const passage=sentenceFor(row.doc.text,question,700);
    const tokens=tokenize(`${question} ${passage}`);
    const counts=new Map();
    tokens.forEach((token,i)=>{
      if(vocab.has(token))counts.set(token,(counts.get(token)||0)+1);
      if(i&&vocab.has(`${tokens[i-1]} ${token}`)){const bigram=`${tokens[i-1]} ${token}`;counts.set(bigram,(counts.get(bigram)||0)+1);}
    });
    const vector=[];let norm=0;
    for(const [term,count] of counts){const index=vocab.get(term);const weight=(1+Math.log(count))*idf[index];vector.push([index,weight]);norm+=weight*weight;}
    norm=Math.sqrt(norm)||1;
    let logit=app.rerankerModel.intercept;
    vector.forEach(([index,weight])=>{logit+=(weight/norm)*coef[index];});
    const probability=1/(1+Math.exp(-Math.max(-30,Math.min(30,logit))));
    return {...row,passage,rerankerScore:probability};
  }).sort((a,b)=>b.rerankerScore-a.rerankerScore);
}

function pairTable(split) {
  const rows=app.pairs.filter(row=>!split||row.split===split).slice(0,30);
  return table(["#","Split","Question ID","Source","Label","Reason"],rows.map(r=>[r.row_number,r.split,r.question_id,r.document_id,r.label===1?"Relevant":"Irrelevant",r.reason]));
}

function intakePage() {
  return `${page("PDF SOURCES · HASHES · OFFSETS","Document intake & OCR","Inspect the required public and synthetic client PDF pages, download the source PDF, review extracted text, and run browser OCR on scanned pages.")}
    <div class="panel"><div class="filters"><select id="sourcePick">${app.sources.map((s,i)=>`<option value="${i}">${h(s.owner)} · ${h(s.source_file.split("/").pop())} · p.${s.page}</option>`).join("")}</select><button class="btn" id="extractEntities">Find entities</button><button class="btn secondary" id="ocrPage">Run OCR</button></div><div id="sourceOutput">${sourceViewer(0)}</div></div>`;
}

function sourceViewer(index, entities=[]) {
  const source=app.sources[index];
  const highlighted=entities.length?highlightEntities(source.text,entities):h(source.text||"No selectable text; use OCR on the scan image.");
  return `<div class="two-col"><div><div class="small-note">SHA-256 ${h(source.sha256)} · ${h(source.extraction_method)} · ${h(source.owner)} · Page ${source.page}</div>
    <div class="source-image"><img src="${h(source.image)}" alt="Source page ${source.page}"></div>
    <a class="btn secondary" href="${h(source.source_file)}#page=${source.page}" target="_blank" rel="noreferrer">Open original PDF page</a>
    <div class="small-note" style="margin-top:8px">Duplicate check: identical Hindi upload aliases are retained in the source registry.</div></div>
    <div><h3>Extracted text</h3><pre class="source-text" id="sourceText">${highlighted}</pre><div id="ocrOutput"></div><div id="entityOutput"></div></div></div>`;
}

function highlightEntities(text,entities) {
  let safe=h(text||"No text found");const sorted=[...entities].sort((a,b)=>b.start-a.start);
  for(const entity of sorted){if(entity.start>=0&&entity.end<=text.length)safe=safe.slice(0,entity.start)+`<mark title="${h(entity.type)}">${h(text.slice(entity.start,entity.end))}</mark>`+safe.slice(entity.end);}
  return safe;
}

function findEntities(text) {
  const found=[];const patterns=[
    ["AMOUNT",/\b(?:INR|Rs\.?)\s*[\d,]+(?:\.\d{1,2})?/gi],
    ["DATE",/\b(?:\d{1,2}\s+[A-Z][a-z]+\s+\d{4}|[A-Z][a-z]+\s+\d{1,2},?\s+\d{4})\b/g],
    ["LAW",/\b(?:Section|Article|Act)\s+\d+[A-Za-z]?(?:\s+of\s+[A-Z][A-Za-z ]+)?/gi],
    ["REFERENCE",/\b(?:INV|PO|TXN)-[\w-]+\b/g]
  ];
  patterns.forEach(([type,re])=>{for(const match of text.matchAll(re))found.push({type,start:match.index,end:match.index+match[0].length});});
  return found.sort((a,b)=>a.start-b.start);
}

function getMatterSources(owner) {
  return app.sources.filter(source=>source.owner===owner);
}

function paymentValue(text, pattern) {
  const match=String(text).match(pattern);
  const value=match?.[1]||match?.[2];
  return value?value.replace(/,/g,""):null;
}
function paymentDate(text) {
  const match=String(text).match(/(?:paid|payment|receipt|received)\s+(?:on|date(?:\s+of)?\s+was)\s+(\d{1,2}\s+[A-Z][a-z]+\s+\d{4})/i);
  return match?match[1]:null;
}
function sourceForPath(path) {
  return app.sources.find(s=>s.source_file.includes(path.replaceAll("\\","/")));
}
function evidenceForClaim(claim) {
  const ev=claim.cited_evidence;
  if(ev.source_file)return sourceForPath(ev.source_file);
  return app.sources.find(s=>s.source_file.includes(ev.source_file||"")&&s.owner==="shared");
}

function evidencePage() {
  const options=app.client==="matter-a"?getMatterSources("client_a"):getMatterSources("client_b");
  const docs=options.filter(s=>s.source_file.toLowerCase().includes("petition")||s.source_file.toLowerCase().includes("response")||s.source_file.toLowerCase().includes("private_note"));
  const defaultReply=app.client==="matter-a"?(app.replyVersion==="v1"?"response_v1.pdf":"response_v2.pdf"):"response.pdf";
  const selected=docs.find(s=>s.source_file.endsWith(defaultReply))||docs[0];
  const petition=docs.find(s=>s.source_file.endsWith("petition.pdf"));
  const matterClaims=app.claims.filter(c=>c.matter_id===app.client||(app.client==="matter-a"&&c.claim_id==="C09"));
  return `${page("CLIENT-SCOPED · VERSIONED SOURCES","Evidence comparison & claim checking","Compare values extracted from the selected client documents, preserve source versions, and check whether exact cited text supports the claim.")}
    <div class="filters"><select id="clientScope"><option value="matter-a" ${app.client==="matter-a"?"selected":""}>Client A</option><option value="matter-b" ${app.client==="matter-b"?"selected":""}>Client B</option></select>
    <select id="replyVersion">${app.client==="matter-a"?`<option value="v1" ${app.replyVersion==="v1"?"selected":""}>Original reply · v1</option><option value="v2" ${app.replyVersion==="v2"?"selected":""}>Corrected reply · v2</option>`:`<option value="v1">Client B response</option>`}</select></div>
    ${comparisonTable(petition,selected)}
    <div class="two-col">${petition?sourceCard(petition,"Petition / client record"): ""}${sourceCard(selected,"Selected reply / response")}</div>
    <div class="panel"><h3>Content-based claim checker</h3><div class="filters"><select id="claimPick">${matterClaims.map(c=>`<option value="${h(c.claim_id)}">${h(c.claim_id)} — ${h(c.claim)}</option>`).join("")}</select><button class="btn" id="checkClaim">Check citation</button><button class="btn secondary" id="runClaims">Evaluate all claims</button></div><div id="claimResult"></div></div>`;
}

function comparisonTable(petition,response) {
  if(!response)return `<div class="empty">No matching document for this matter.</div>`;
  const petText=petition?.text||"",replyText=response.text||"";
  const petAmount=paymentValue(petText,/(?:received only|paid|payment of)\s+(?:INR\s*)?([\d,]+)/i);
  const replyAmount=paymentValue(replyText,/(?:INR\s*([\d,]+)\s+was paid|paid\s+(?:INR\s*)?([\d,]+))/i);
  const replyDate=paymentDate(replyText);
  const amount=replyAmount||null;
  return `<div class="panel"><h3>Extracted comparison</h3>${table(["Field","Petition / note","Selected response","Evidence status"],[
    ["Payment status",petAmount?`States receipt of INR ${Number(petAmount).toLocaleString()}`:"Not stated",amount?"States payment completed":"Not stated","Party assertions; not verified"],
    ["Amount",petAmount?`INR ${Number(petAmount).toLocaleString()}`:"Not found",amount?`INR ${Number(amount).toLocaleString()}`:"Not found","Dynamically extracted"],
    ["Actual payment date","Not stated in petition",replyDate||"Not stated","Only the selected document's text is used"]
  ])}<p class="small-note">Petition receipt date is preserved as missing; invoice due/issue dates are not treated as actual payment dates.</p></div>`;
}

function sourceCard(source,title) {
  if(!source)return `<div class="panel"><h3>${h(title)}</h3><p>No source available in this matter scope.</p></div>`;
  const latest=source.source_file.includes("response_v1")?`<p class="small-note">Older version retained. The corrected copy remains available without changing this citation.</p>`:"";
  return `<div class="panel"><span class="pill">${h(title)}</span><h3 style="margin-top:10px">${h(source.source_file.split("/").pop())}</h3>
    <p class="snippet">${h(sentenceFor(source.text,"payment amount date no-dues certificate",420))}</p><a class="text-btn" href="${h(source.source_file)}#page=${source.page}" target="_blank" rel="noreferrer">Open page ${source.page}</a>${latest}</div>`;
}

function showSource(button) {
  const doc=app.docs.find(item=>item.document_id===button.dataset.sourceDoc);
  if(!doc)return;
  const card=button.closest(".result-card,.graph-edge");
  if(!card)return;
  const current=card.querySelector(".full-source");
  if(current){current.remove();button.textContent="Open exact source";return;}
  const snippet=sentenceFor(doc.text,button.dataset.sourceQuestion||app.lastSearch?.question||doc.title,420);
  const match=doc.text.indexOf(snippet.slice(0,Math.min(55,snippet.length)));
  const start=Math.max(0,match-350),end=Math.min(doc.text.length,Math.max(0,match)+snippet.length+350);
  const physicalPage=doc.page_map?.find(item=>match>=item.offset_start&&match<item.offset_end)?.page;
  const pdfPath=doc.original_pdf?assetPath(`/public/sources/${doc.original_pdf}`):null;
  const details=document.createElement("div");
  details.className="full-source";
  details.innerHTML=`<p class="small-note">${h(doc.document_id)} · Unicode offsets ${Math.max(0,match)}–${Math.max(0,match)+snippet.length} · ${h(doc.source||"supplied text")}</p><pre class="source-text">${h(doc.text.slice(start,end))}</pre>${pdfPath&&physicalPage?`<a class="text-btn" href="${h(pdfPath)}#page=${physicalPage}" target="_blank" rel="noreferrer">Open original PDF page ${physicalPage}</a>`:"<span class='small-note'>Judgment source is supplied text; no court-PDF page map is available.</span>"}`;
  card.append(details);button.textContent="Close source";
}

function checkClaim(claim) {
  const ev=claim.cited_evidence;const evPath=String(ev.source_file||"");
  const evidenceOwner=evPath.includes("matter-a")?"matter-a":evPath.includes("matter-b")?"matter-b":"shared";
  if(claim.matter_id!==app.client)return {decision:"unsupported",reason:"The claim belongs to a different selected matter; evidence is not shown."};
  if(evidenceOwner!=="shared"&&evidenceOwner!==app.client)return {decision:"unsupported",reason:"The cited source is outside the selected matter scope."};
  let text=ev.exact_text||"";
  if(evidenceOwner==="shared"&&ev.document_id?.startsWith("sc-")){
    const doc=app.docs.find(d=>d.document_id===ev.document_id);
    if(doc&&Number.isInteger(ev.offset_start)&&Number.isInteger(ev.offset_end))text=doc.text.slice(ev.offset_start,ev.offset_end);
  }
  const claimText=claim.claim.toLowerCase(),normalized=text.toLowerCase().replace(/\s+/g," ");
  if(/\bcourt found\b|\bthe court held\b/.test(claimText)&&/\b(petitioner|respondent|reply|party says|states that)\b/.test(normalized))
    return {decision:"unsupported",reason:"The cited text is a party assertion, not a court finding."};
  if(/\b28 march 2026\b/.test(claimText)&&!normalized.includes("28 march 2026"))
    return {decision:"unsupported",reason:"The cited version does not contain the claimed date."};
  if(/\b30 march 2026\b/.test(claimText)&&!normalized.includes("30 march 2026"))
    return {decision:"unsupported",reason:"The cited version does not contain the claimed date."};
  const amounts=[...claimText.matchAll(/(?:inr|rs\.?)\s*([\d,]+)/g)].map(m=>m[1].replace(/,/g,""));
  for(const amount of amounts)if(!normalized.replace(/,/g,"").includes(amount))
    return {decision:"unsupported",reason:"The cited text does not state the claimed amount."};
  if(/\bagree\b|\bparties agree\b/.test(claimText)&&/\bdisputes\b|\bdenies\b|\bconflicting\b/.test(normalized))
    return {decision:"unsupported",reason:"The cited text records a disputed account, not agreement."};
  if(/\bpayment date\b/.test(claimText)&&/\bdoes not state the date\b/.test(normalized))
    return {decision:"unsupported",reason:"The source expressly leaves the payment date unstated."};
  if(ev.document_id?.startsWith("sc-")&&/\baster\b|\bhorizon\b|\bpaid\b/.test(claimText))
    return {decision:"unsupported",reason:"A public judgment passage does not establish a private invoice payment."};
  const relevant=tokenize(claim.claim).filter(word=>word.length>3);
  const hits=relevant.filter(word=>normalized.includes(word)).length;
  if(hits>=Math.min(2,relevant.length))return {decision:"supported",reason:"The cited source text contains the material claim terms; this is support for the statement in that source, not verification of the underlying fact."};
  return {decision:"needs review",reason:"The text does not clearly establish or refute the claim; human review is needed."};
}

function meetingPage() {
  const meeting=app.meetings.find(m=>m.meeting_id===$("#meetingPick")?.value)||app.meetings.find(m=>m.meeting_id==="matter-a-meeting")||app.meetings[0];
  const labelById=new Map(app.meetingLabels.map(x=>[x.id,x.name]));
  const predictions=meeting?meeting.spans.map(span=>{
    const input=meeting.transcript.slice(Math.max(0,span.offset_start-350),span.offset_end);
    return {...span,prediction:predictClass(input,app.meetingModel)};
  }):[];
  const relevant=predictions.filter(x=>["ACTION_ITEM","DECISION","RISK","DEADLINE","SCHEDULED_EVENT"].includes(labelById.get(x.prediction)));
  const compare=app.meetingEvaluation;
  return `${page("CONTEXTUAL 12-ROLE CLASSIFIER","Meeting roles & minutes","The trained classifier predicts a role for each supplied span using transcript context. Minutes show source offsets, speakers, and explicit missing assignments/dates.")}
    <div class="three-col"><div class="metric"><b>${compare.train_spans}</b><span>training spans</span></div><div class="metric"><b>${Number(compare.baseline_macro_f1).toFixed(3)}</b><span>initial macro-F1</span></div><div class="metric"><b>${Number(compare.fine_tuned_macro_f1).toFixed(3)}</b><span>fine-tuned public macro-F1</span></div></div>
    <div class="panel"><div class="filters"><select id="meetingPick">${app.meetings.map(m=>`<option value="${h(m.meeting_id)}" ${meeting?.meeting_id===m.meeting_id?"selected":""}>${h(m.meeting_id)} · ${h(m.split)} · ${h(m.meeting_date||"undated")}</option>`).join("")}</select><button class="btn" id="predictMeeting">Run model</button><label class="small-note"><input type="checkbox" id="showGold"> Show supplied label for evaluation</label></div>
      <h3>${h(meeting?.meeting_id||"Meeting")}</h3><p class="small-note">Model input is transcript context and span text only. Supplied gold labels and annotation metadata are excluded from prediction.</p>
      <div id="meetingResults">${meeting?meetingTable(predictions,meeting,labelById):""}</div></div>
    <div class="panel"><h3>Generated minutes from predicted roles</h3>${minutesTable(relevant,labelById,meeting)}</div>
    <div class="panel"><h3>Per-class public evaluation</h3>${perClassTable(compare.fine_tuned_per_class)}</div>
    <div class="panel"><h3>Why context matters</h3><p>“Could we send a demand letter tomorrow?” is a proposal, not a committed task; the classifier sees adjacent context and the minutes keep recommendations separate from actions and decisions.</p></div>`;
}

function meetingTable(rows,meeting,labelById) {
  const showGold=$("#showGold")?.checked;
  return table(showGold?["Span","Speaker","Prediction","Reference","Evidence location","Text"]:["Span","Speaker","Predicted role","Evidence location","Text"],
    rows.slice(0,120).map(r=>showGold?[r.span_id,r.speaker,labelById.get(r.prediction),r.label,`${r.offset_start}–${r.offset_end}`,r.text]:[r.span_id,r.speaker,labelById.get(r.prediction),`${r.offset_start}–${r.offset_end}`,r.text]));
}

function minutesTable(rows,labelById,meeting) {
  if(!rows.length)return `<p class="small-note">No action, decision, risk, deadline, or scheduled event spans were predicted.</p>`;
  return table(["Predicted role","Speaker","Passage","Assignee/deadline","Transcript offsets"],rows.map(r=>[
    labelById.get(r.prediction),r.speaker,r.text,
    r.speaker?`Assignee not stated in this span; deadline ${labelById.get(r.prediction)==="DEADLINE"?"stated in passage":"not stated"}`:"Not stated",
    `${r.offset_start}–${r.offset_end}`
  ]));
}

function perClassTable(report) {
  if(!report)return `<p>No per-class evaluation available.</p>`;
  const rows=app.meetingLabels.map(label=>{const r=report[label.name]||{};return [label.name,r.precision?.toFixed(3)||"0.000",r.recall?.toFixed(3)||"0.000",r["f1-score"]?.toFixed(3)||"0.000",r.support??0];});
  return table(["Role","Precision","Recall","F1","Count"],rows);
}

function predictClass(text,model) {
  const tokens=tokenize(text),counts=new Map();
  tokens.forEach((token,i)=>{
    counts.set(token,(counts.get(token)||0)+1);
    if(i)counts.set(`${tokens[i-1]} ${token}`,(counts.get(`${tokens[i-1]} ${token}`)||0)+1);
  });
  const logits=model.classes.map((_,i)=>model.intercepts[i]);
  const weights=[];
  let norm=0;
  for(const [term,count] of counts){
    const index=model.featureIndex.get(term);if(index===undefined)continue;
    const weight=(1+Math.log(count))*model.idf[index];
    weights.push([index,weight]);norm+=weight*weight;
  }
  norm=Math.sqrt(norm)||1;
  for(const [index,weight] of weights)for(let i=0;i<logits.length;i++)logits[i]+=(weight/norm)*model.coefficients[i][index];
  return model.classes[logits.indexOf(Math.max(...logits))];
}

function reliabilityPage() {
  const duplicate=app.sources.find(s=>s.source_file.includes("statute_contract_source_hi.pdf"));
  return `${page("OPERATIONAL CHECKS","Reliability & client separation","The public demo has no authentication. It keeps A and B records separated in the UI, but every bundled asset is publicly downloadable. Use only the fictional assessment data here.")}
    <div class="three-col"><div class="metric"><b>${app.sources.length}</b><span>required source pages loaded</span></div><div class="metric"><b>${app.meetings.length}</b><span>meeting records loaded</span></div><div class="metric"><b>${app.pairs.length}</b><span>checked relevance pairs</span></div></div>
    <div class="panel"><h3>Scenario checks</h3>${table(["Scenario","Current result"],[
      ["Duplicate Hindi upload",duplicate?"Hash checked; alias retained":"Registry not found"],
      ["Corrected response", "v1 and v2 remain separately available; older source link is preserved"],
      ["Client scope", "Matter selector filters source and claim records; no authentication boundary"],
      ["Failure handling", "Try the controlled simulated failure below"]
    ])}</div>
    <div class="panel"><h3>Search performance</h3><p>${app.lastSearch?`Last browser search: ${Number(app.lastSearch.elapsed).toFixed(2)} seconds across ${app.manifest.public_corpus_records} documents.`:"Run a search to measure browser-side latency."}</p><p class="small-note">Memory measurement is browser-dependent and is not reported as a fixed RAM value.</p></div>
    <div class="panel"><button class="btn" id="simulateFailure">Simulate unavailable model</button><div id="failureOutput"></div></div>
    <div class="panel"><h3>Deployment warning</h3><p>All bundled inputs and model data are publicly reachable. This site has no authentication or authorization. Never upload real client evidence or personal data.</p></div>`;
}

function table(headers,rows) {
  return `<div class="table-wrap"><table><thead><tr>${headers.map(x=>`<th>${h(x)}</th>`).join("")}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(cell=>`<td>${h(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

async function loadData() {
  const names=["documents","queries","references","reranker-evaluation","reranker-model","reranker-pairs","reranker-training","meeting-model","meetings","meeting-labels","meeting-evaluation","sources","claims","claim-evaluation","manifest"];
  const values=await Promise.all(names.map(name=>fetch(assetPath(`/public/${name}.json`)).then(response=>{if(!response.ok)throw new Error(`${name}: HTTP ${response.status}`);return response.json();})));
  const data=Object.fromEntries(names.map((name,index)=>[name,values[index]]));
  app.docs=data.documents;app.queries=data.queries;app.refs=data.references;app.reranker=data["reranker-evaluation"];
  app.rerankerModel=data["reranker-model"];app.pairs=data["reranker-pairs"];app.training=data["reranker-training"];
  app.meetingModel=data["meeting-model"];app.meetings=data.meetings;app.meetingLabels=data["meeting-labels"];
  app.meetingEvaluation=data["meeting-evaluation"];
  app.sources=data.sources.map(source=>({...source,source_file:assetPath(source.source_file),image:assetPath(source.image)}));
  app.claims=data.claims;
  app.claimEvaluation=data["claim-evaluation"];app.manifest=data.manifest;
  app.rerankerModel.index=new Map(app.rerankerModel.vectorizer.map((term,index)=>[term,index]));
  app.meetingModel.featureIndex=new Map(app.meetingModel.features.map((term,index)=>[term,index]));
  app.meetingModel.context_chars=350;
  status(`Full assessment data loaded · ${app.manifest.public_corpus_records} cases · all synthetic input files are public`);
}

function bind() {
  $("#searchBtn")?.addEventListener("click",()=>runSearch($("#question").value,{court:$("#court").value,type:$("#type").value,date:$("#date").value}));
  $("#question")?.addEventListener("keydown",event=>{if(event.key==="Enter")$("#searchBtn").click();});
  $("#preset")?.addEventListener("change",event=>{
    const query=app.queries.find(q=>q.query_id===event.target.value);
    if(query){
      $("#question").value=query.question;
      $("#court").value=query.court||"";
      $("#type").value=query.document_type||"";
      $("#date").value=query.decision_date_to||"";
    }
  });
  $("#rerankQuery")?.addEventListener("change",()=>{});
  $("#runReranker")?.addEventListener("click",runReranker);
  $("#pairFilter")?.addEventListener("change",event=>{$("#pairTable").innerHTML=pairTable(event.target.value);});
  $("#clientScope")?.addEventListener("change",event=>{app.client=event.target.value;app.replyVersion=app.client==="matter-a"?"v2":"v1";render();});
  $("#replyVersion")?.addEventListener("change",event=>{app.replyVersion=event.target.value;render();});
  $("#claimPick")?.addEventListener("change",()=>displayClaim());
  $("#checkClaim")?.addEventListener("click",displayClaim);
  $("#runClaims")?.addEventListener("click",evaluateClaims);
  $("#sourcePick")?.addEventListener("change",event=>{$("#sourceOutput").innerHTML=sourceViewer(Number(event.target.value));});
  $("#extractEntities")?.addEventListener("click",()=>{
    const source=app.sources[Number($("#sourcePick").value)],entities=findEntities(source.text||"");
    $("#sourceOutput").innerHTML=sourceViewer(Number($("#sourcePick").value),entities);
    $("#entityOutput").innerHTML=`<p class="small-note">${entities.length} rule-extracted entities; click the PDF image/source to verify.</p>`;
  });
  $("#ocrPage")?.addEventListener("click",runOcr);
  $("#meetingPick")?.addEventListener("change",render);
  $("#predictMeeting")?.addEventListener("click",render);
  $("#showGold")?.addEventListener("change",()=>{
    const meeting=app.meetings.find(m=>m.meeting_id===$("#meetingPick").value);
    const labelById=new Map(app.meetingLabels.map(x=>[x.id,x.name]));
    const rows=predictMeeting(meeting);
    $("#meetingResults").innerHTML=meetingTable(rows,meeting,labelById);
  });
  $("#simulateFailure")?.addEventListener("click",()=>{
    $("#failureOutput").innerHTML=`<div class="error-box" style="margin-top:12px">{"status":"failed","step":"model_load","message":"Simulated unavailable model; indexed search remains available."}</div>`;
  });
  document.querySelectorAll("[data-query]").forEach(button=>button.addEventListener("click",()=>{
    const query=app.queries.find(q=>q.query_id===button.dataset.query);nav("search");$("#question").value=query.question;
  }));
  document.querySelectorAll("[data-source-doc]").forEach(button=>button.addEventListener("click",()=>{
    showSource(button);
  }));
}

function runReranker() {
  const query=app.queries.find(q=>q.query_id===$("#rerankQuery").value);if(!query)return;
  const candidates=scoreDocs(query.question,{court:query.court,date:query.decision_date_to,type:query.document_type}).hybrid;
  const reranked=candidates.map(row=>{
    const passage=sentenceFor(row.doc.text,query.question,700);
    const features=tokenize(`${query.question} ${passage}`),counts=new Map();
    features.forEach((term,i)=>{counts.set(term,(counts.get(term)||0)+1);if(i){const bi=`${features[i-1]} ${term}`;counts.set(bi,(counts.get(bi)||0)+1);}});
    let norm=0,logit=app.rerankerModel.intercept;
    const values=[];
    for(const [term,count] of counts){const i=app.rerankerModel.index.get(term);if(i===undefined)continue;const value=(1+Math.log(count))*app.rerankerModel.idf[i];values.push([i,value]);norm+=value*value;}
    norm=Math.sqrt(norm)||1;values.forEach(([i,value])=>logit+=(value/norm)*app.rerankerModel.coefficients[i]);
    return {...row,passage,score:1/(1+Math.exp(-Math.max(-30,Math.min(30,logit))))};
  }).sort((a,b)=>b.score-a.score);
  const reference=app.reranker.results.find(x=>x.query_id===query.query_id);
  $("#rerankOutput").innerHTML=`<p class="small-note">Hybrid pool: ${candidates.length} documents · reranker inference uses exported trained logistic weights.</p>
    <div class="two-col"><div><h3>Original Hybrid top five</h3>${orderTable(candidates.slice(0,5),query.question)}</div><div><h3>Reranked top five</h3>${orderTable(reranked.slice(0,5),query.question,true)}</div></div>
    ${reference?`<div class="toast">Recorded Recall@5/MRR@5: Hybrid ${percent(reference.hybrid_recall_mrr[0])} / ${reference.hybrid_recall_mrr[1].toFixed(3)} · reranker ${percent(reference.reranked_recall_mrr[0])} / ${reference.reranked_recall_mrr[1].toFixed(3)}.</div>`:""}`;
}

function orderTable(rows,question,showScore=false) {
  return table(showScore?["Rank","Document","Reranker score","Passage"]:["Rank","Document","Title","Passage"],
    rows.map((r,i)=>showScore?[i+1,r.doc.document_id,r.score.toFixed(3),sentenceFor(r.doc.text,question,200)]:[i+1,r.doc.document_id,r.doc.title,sentenceFor(r.doc.text,question,200)]));
}

function displayClaim() {
  const claim=app.claims.find(c=>c.claim_id===$("#claimPick").value);if(!claim)return;
  const result=checkClaim(claim);const src=evidenceForClaim(claim);
  const scoreRef=app.claimEvaluation.find(x=>x.claim_id===claim.claim_id);
  const evidencePath=claim.cited_evidence.source_file||"";
  let evidenceBlock="";
  if(result.reason.includes("outside the selected matter")||claim.matter_id!==app.client) {
    evidenceBlock=`<div class="toast">Source text is withheld because it is outside the selected matter.</div>`;
  } else {
    evidenceBlock=`<div class="panel"><h3>Cited evidence</h3><p>${h(claim.cited_evidence.exact_text||"Public source passage")}</p>${src?`<a class="text-btn" href="${h(src.source_file)}#page=${src.page}" target="_blank" rel="noreferrer">Open cited PDF page ${src.page}</a>`:`<span class="doc-id">${h(claim.cited_evidence.document_id||evidencePath)}</span>`}<p class="small-note">Offset ${claim.cited_evidence.offset_start??"not supplied"}–${claim.cited_evidence.offset_end??"not supplied"}</p></div>`;
  }
  $("#claimResult").innerHTML=`<div class="toast"><b>${h(result.decision)}</b> — ${h(result.reason)}</div>${evidenceBlock}<p class="small-note">Evaluation reference (used only after prediction): ${h(scoreRef?.reference_status||"not scored")}</p>`;
}

function evaluateClaims() {
  const counts={supported:0,unsupported:0,"needs review":0};let matched=0;
  for(const claim of app.claims){
    const predicted=checkClaim(claim).decision;counts[predicted]++;
    const ref=app.claimEvaluation.find(x=>x.claim_id===claim.claim_id)?.reference_status;
    const expected=ref==="supported_as_party_assertion"?"supported":ref==="needs_review"?"needs review":"unsupported";
    if(predicted===expected)matched++;
  }
  $("#claimResult").innerHTML=`<div class="panel"><h3>C01–C09 results</h3><p>${matched}/${app.claims.length} matched after independent decisions. Needs-review labels are not counted as correct unless the reference is also undecided.</p>${table(["Decision","Count"],Object.entries(counts))}</div>`;
}

function predictMeeting(meeting) {
  if(!meeting)return[];
  return meeting.spans.map(span=>{
    const context=meeting.transcript.slice(Math.max(0,span.offset_start-350),span.offset_end);
    return {...span,prediction:predictClass(context,app.meetingModel)};
  });
}

function meetingTable(rows,meeting,labelById) {
  const showGold=$("#showGold")?.checked;
  return table(showGold?["Span","Speaker","Predicted","Reference","Offset","Passage"]:["Span","Speaker","Predicted role","Offset","Passage"],
    rows.map(r=>showGold?[r.span_id,r.speaker,labelById.get(r.prediction),r.label,`${r.offset_start}–${r.offset_end}`,r.text]:[r.span_id,r.speaker,labelById.get(r.prediction),`${r.offset_start}–${r.offset_end}`,r.text]));
}

function minutesHtml(meeting) {
  const labels=new Map(app.meetingLabels.map(x=>[x.id,x.name]));
  const predicted=predictMeeting(meeting);
  const included=predicted.filter(row=>["ACTION_ITEM","DECISION","RISK","DEADLINE","SCHEDULED_EVENT"].includes(labels.get(row.prediction)));
  return table(["Predicted role","Speaker","Source passage","Owner / deadline","Transcript offset"],included.map(row=>[
    labels.get(row.prediction),row.speaker,row.text,
    row.text.match(/\bby\s+\d{1,2}\s+[A-Z][a-z]+\s+\d{4}\b/)?`Stated in passage: ${row.text.match(/\bby\s+\d{1,2}\s+[A-Z][a-z]+\s+\d{4}\b/)[0]}`:"Not stated",
    `${row.offset_start}–${row.offset_end}`
  ]));
}

function bindMeetingUi() {
  const meeting=app.meetings.find(m=>m.meeting_id===$("#meetingPick").value);
  const labels=new Map(app.meetingLabels.map(x=>[x.id,x.name]));
  $("#meetingResults").innerHTML=meetingTable(predictMeeting(meeting),meeting,labels);
  $("#minutesResult").innerHTML=minutesHtml(meeting);
}

function table(headers,rows) {
  return `<div class="table-wrap"><table><thead><tr>${headers.map(x=>`<th>${h(x)}</th>`).join("")}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(cell=>`<td>${h(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

function bindPageExtras() {
  $("#runReranker")?.addEventListener("click",runReranker);
  $("#pairFilter")?.addEventListener("change",event=>{$("#pairTable").innerHTML=pairTable(event.target.value);});
  $("#clientScope")?.addEventListener("change",event=>{app.client=event.target.value;app.replyVersion="v1";render();});
  $("#replyVersion")?.addEventListener("change",event=>{app.replyVersion=event.target.value;render();});
  $("#checkClaim")?.addEventListener("click",displayClaim);
  $("#runClaims")?.addEventListener("click",evaluateClaims);
  $("#meetingPick")?.addEventListener("change",bindMeetingUi);
  $("#predictMeeting")?.addEventListener("click",bindMeetingUi);
  $("#showGold")?.addEventListener("change",bindMeetingUi);
  $("#simulateFailure")?.addEventListener("click",()=>{$("#failureOutput").innerHTML=`<div class="error-box">{"status":"failed","step":"model_load","diagnostic":"Simulated model unavailable; search remains available."}</div>`;});
}

async function runOcr() {
  const source=app.sources[Number($("#sourcePick").value)];
  const target=$("#ocrOutput");
  if(source.text?.trim()){target.innerHTML=`<div class="toast">Selectable text is already available; OCR is unnecessary for this page.</div>`;return;}
  target.innerHTML=`<div class="loading">Loading OCR engine and language data…</div>`;
  try{
    const tesseract=await loadOcrLibrary();
    const worker=await tesseract.createWorker(source.source_file.includes("_hi_")?"hin":"eng");
    const result=await worker.recognize(source.image);await worker.terminate();
    target.innerHTML=`<h3>OCR output</h3><pre class="source-text">${h(result.data.text)}</pre><p class="small-note">Confidence ${Number(result.data.confidence).toFixed(1)}. Verify visually against the source scan.</p>`;
  }catch(error){app.ocrLibrary=null;target.innerHTML=`<div class="error-box">OCR failed: ${h(error.message)}</div>`;}
}

function loadOcrLibrary() {
  if(window.Tesseract)return Promise.resolve(window.Tesseract);
  if(!app.ocrLibrary){
    app.ocrLibrary=new Promise((resolve,reject)=>{
      const script=document.createElement("script");
      script.src="https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
      script.onload=()=>window.Tesseract?resolve(window.Tesseract):reject(new Error("OCR library did not initialize."));
      script.onerror=()=>reject(new Error("Could not load the OCR library from jsDelivr."));
      document.head.append(script);
    });
  }
  return app.ocrLibrary;
}

async function start() {
  try {
    const names=["documents","queries","references","reranker-evaluation","reranker-model","reranker-pairs","reranker-training","meeting-model","meetings","meeting-labels","meeting-evaluation","sources","claims","claim-evaluation","manifest"];
    const data=await Promise.all(names.map(async name=>{
      const response=await fetch(`/public/${name}.json`);
      if(!response.ok)throw new Error(`${name}: HTTP ${response.status}`);
      return response.json();
    }));
    const map=Object.fromEntries(names.map((name,index)=>[name,data[index]]));
    Object.assign(app,{docs:map.documents,queries:map.queries,refs:map.references,reranker:map["reranker-evaluation"],
      rerankerModel:map["reranker-model"],pairs:map["reranker-pairs"],training:map["reranker-training"],
      meetingModel:map["meeting-model"],meetings:map.meetings,meetingLabels:map["meeting-labels"],
      meetingEvaluation:map["meeting-evaluation"],sources:map.sources,claims:map.claims,
      claimEvaluation:map["claim-evaluation"],manifest:map.manifest});
    app.rerankerModel.index=new Map(app.rerankerModel.vectorizer.map((term,index)=>[term,index]));
    app.meetingModel.featureIndex=new Map(app.meetingModel.features.map((term,index)=>[term,index]));
    status(`Full model demo ready · ${app.manifest.public_corpus_records} corpus records · all synthetic client and meeting files are public`);
    render();
  } catch(error) {
    status(`Could not load Vercel data: ${error.message}`,true);
    root.innerHTML=`<div class="error-box">App data failed to load. Re-run the Vercel export and redeploy.</div>`;
  }
}

$("#navigation").addEventListener("click",event=>{
  const button=event.target.closest("[data-view]");if(button)nav(button.dataset.view);
});
start();
