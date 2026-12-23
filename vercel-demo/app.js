const state = { docs: [], queries: [], refs: [], reranker: null, manifest: null, view: "search", last: null };
const $ = (selector) => document.querySelector(selector);
const viewRoot = $("#view");

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[char]));
const tokenize = (text) => (text.toLowerCase().match(/[a-z0-9]+/g) || []).filter((token) => token.length > 1);
const queryList = () => state.queries.map((q) => `<option value="${escapeHtml(q.query_id)}">${escapeHtml(q.query_id)} · ${escapeHtml(q.question)}</option>`).join("");
const pct = (n) => `${(n * 100).toFixed(1)}%`;

function setStatus(text, error = false) {
  const status = $("#status");
  status.textContent = text;
  status.classList.toggle("error", error);
}

function setView(name) {
  state.view = name;
  document.querySelectorAll(".nav-link").forEach((el) => el.classList.toggle("active", el.dataset.view === name));
  const titles = {
    search: "Legal search", graph: "Graph explorer", reranker: "Reranker results",
    intake: "Public documents", evidence: "Evidence review", meetings: "Meeting model",
    reliability: "Reliability"
  };
  $("#crumb").textContent = titles[name];
  render();
}

function pageHeading(eyebrow, title, lede) {
  return `<div class="eyebrow">${escapeHtml(eyebrow)}</div><h1>${escapeHtml(title)}</h1><p class="lede">${escapeHtml(lede)}</p>`;
}

function render() {
  const renderers = {
    search: renderSearch,
    graph: renderGraph,
    reranker: renderReranker,
    intake: renderIntake,
    evidence: renderEvidence,
    meetings: renderMeetings,
    reliability: renderReliability
  };
  viewRoot.innerHTML = renderers[state.view]();
  bindView();
}

function renderSearch() {
  const heading = pageHeading("PUBLIC CORPUS · 244 RECORDS", "Find useful legal passages", "Search historical judgments and statutory extracts. Compare lexical, TF‑IDF and hybrid rankings with source-linked passages.");
  const stats = `<div class="stats">
    <div class="stat"><strong>${state.manifest.public_corpus_records}</strong><span>indexed public records</span></div>
    <div class="stat"><strong>${Number(state.manifest.public_corpus_words).toLocaleString()}</strong><span>corpus words</span></div>
    <div class="stat"><strong>Q01–Q09</strong><span>public evaluation questions</span></div>
  </div>`;
  const form = `<div class="searchbox"><input id="question" aria-label="Search question" placeholder="Ask a legal research question…" value="${escapeHtml(state.last?.question || "")}"><button class="btn" id="searchBtn">Search corpus</button></div>
  <div class="filters">
    <select id="preset"><option value="">Choose a supplied question…</option>${queryList()}</select>
    <select id="court"><option value="">Any court</option><option>Supreme Court of India</option></select>
    <select id="type"><option value="">Any document type</option><option value="judgment">Judgments</option><option value="statutory_extract">Statutory extracts</option></select>
    <select id="date"><option value="">Any decision date</option><option value="2005-12-31">On or before 2005</option></select>
  </div>`;
  let results = "";
  if (state.last) results = renderRankings(state.last);
  return `${heading}${stats}${form}${results}`;
}

function scoreDocs(question, filters = {}) {
  const qtokens = tokenize(question);
  const qtf = new Map();
  qtokens.forEach((t) => qtf.set(t, (qtf.get(t) || 0) + 1));
  const df = new Map();
  state.docs.forEach((doc) => {
    const seen = new Set(tokenize(doc.text));
    seen.forEach((t) => df.set(t, (df.get(t) || 0) + 1));
  });
  const avgLength = state.docs.reduce((sum, doc) => sum + doc.word_count, 0) / state.docs.length;
  const rows = [];
  for (const doc of state.docs) {
    if (filters.court && doc.court !== filters.court) continue;
    if (filters.type && doc.document_type !== filters.type) continue;
    if (filters.date && doc.decision_date && doc.decision_date > filters.date) continue;
    const tokens = tokenize(doc.text);
    const length = tokens.length || 1;
    const tf = new Map();
    tokens.forEach((t) => { if (qtf.has(t)) tf.set(t, (tf.get(t) || 0) + 1); });
    let bm25 = 0, dense = 0, qnorm = 0, dnorm = 0;
    for (const [term, qcount] of qtf) {
      const termDf = df.get(term) || 0;
      const idf = Math.log(1 + (state.docs.length - termDf + 0.5) / (termDf + 0.5));
      const count = tf.get(term) || 0;
      const denom = count + 1.2 * (1 - 0.75 + 0.75 * length / avgLength);
      bm25 += idf * (count * 2.2 / (denom || 1));
      const qweight = (1 + Math.log(qcount)) * idf;
      const dweight = count ? (1 + Math.log(count)) * idf : 0;
      dense += qweight * dweight;
      qnorm += qweight * qweight;
      dnorm += dweight * dweight;
    }
    dense = qnorm && dnorm ? dense / Math.sqrt(qnorm * dnorm) : 0;
    rows.push({ doc, bm25, dense });
  }
  const sparse = [...rows].sort((a, b) => b.bm25 - a.bm25).slice(0, 20);
  const dense = [...rows].sort((a, b) => b.dense - a.dense).slice(0, 20);
  const fused = new Map();
  sparse.forEach((row, i) => fused.set(row.doc.document_id, 1 / (60 + i + 1)));
  dense.forEach((row, i) => fused.set(row.doc.document_id, (fused.get(row.doc.document_id) || 0) + 1 / (60 + i + 1)));
  const byId = new Map(rows.map((r) => [r.doc.document_id, r]));
  const hybrid = [...fused].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([id, score]) => ({ ...byId.get(id), rrf: score }));
  return { sparse, dense, hybrid };
}

function makeSnippet(text, query, max = 420) {
  const terms = tokenize(query);
  const sentences = text.split(/(?<=[.!?])\s+|\n+/);
  let best = sentences[0] || text.slice(0, max);
  let bestScore = -1;
  for (const sentence of sentences) {
    const lower = sentence.toLowerCase();
    const score = terms.reduce((n, term) => n + (lower.includes(term) ? 1 : 0), 0);
    if (score > bestScore && sentence.trim()) { best = sentence; bestScore = score; }
  }
  if (best.length > max) best = `${best.slice(0, max).trim()}…`;
  return best;
}

function cards(rows, query, label) {
  if (!rows.length) return `<div class="empty">No results match the selected filters.</div>`;
  return `<div class="result-grid">${rows.slice(0, 5).map((row, i) => {
    const d = row.doc;
    const snippet = makeSnippet(d.text, query);
    const offset = d.text.indexOf(snippet.slice(0, Math.min(60, snippet.length)));
    return `<article class="result-card">
      <div class="result-top"><span class="rank">${label} · ${String(i + 1).padStart(2, "0")}</span><span class="doc-id">${escapeHtml(d.document_id)}</span></div>
      <h3>${escapeHtml(d.title)}</h3>
      <div class="meta">${escapeHtml(d.court || "Court not stated")} · ${escapeHtml(d.decision_date || "Date not stated")}</div>
      <div class="snippet">${escapeHtml(snippet)}</div>
      <div class="citation"><span>${escapeHtml(d.document_type)} · ${Math.max(0, offset)}–${Math.max(0, offset) + snippet.length}</span><span>${Number(d.word_count).toLocaleString()} words</span></div>
    </article>`;
  }).join("")}</div>`;
}

function renderRankings(result) {
  const groups = [["Hybrid · RRF", result.hybrid], ["Sparse · BM25", result.sparse], ["Dense · TF‑IDF lexical", result.dense]];
  return `<div class="results-head"><h2>Ranked evidence</h2><p>${result.count} documents after filters</p></div>
    <div class="small-note">TF‑IDF is a transparent lexical vector baseline, not a neural embedding model. Results are research leads, not legal advice.</div>
    ${groups.map(([name, rows]) => `<section class="section-title"><h3>${name}</h3>${cards(rows, result.question, name.split(" · ")[0])}</section>`).join("")}`;
}

function search(question, filters) {
  if (!question.trim()) return;
  const rankings = scoreDocs(question, filters);
  const allowed = state.docs.filter((doc) => (!filters.court || doc.court === filters.court)
    && (!filters.type || doc.document_type === filters.type)
    && (!filters.date || !doc.decision_date || doc.decision_date <= filters.date));
  state.last = { question, ...rankings, count: allowed.length };
  render();
}

function renderGraph() {
  return `${pageHeading("PUBLIC SOURCE RELATIONSHIPS", "Explore cited connections", "A small, transparent graph of source-supported legal references. An edge means a source discusses the connection—not that it endorses or states current law.")}
    <div class="panel"><div class="eyebrow">EXAMPLE PATH</div><h2>Penalty stipulation → reasonable compensation</h2>
      <p>Follow a statutory extract and two public judgments with the same base search filters. Open each source record in Legal search for surrounding context.</p></div>
    <div class="graph-edge"><span class="pill">STATUTE · SECTION 74</span><p><strong>Indian Contract Act, 1872 — supplied extract</strong> <span class="doc-id">statute-contract-extract</span><br>Named penalty → reasonable compensation bounded by the stipulated sum.</p></div>
    <div class="graph-edge"><span class="pill">JUDGMENT · SUPREME COURT</span><p><strong>Fateh Chand vs Balkishan Das</strong> <span class="doc-id">sc-796c056cd27c4167</span><br>Discusses compensation and penalty under Section 74.</p></div>
    <div class="graph-edge"><span class="pill">JUDGMENT · SUPREME COURT</span><p><strong>Oil &amp; Natural Gas Corporation Ltd vs Saw Pipes Ltd</strong> <span class="doc-id">sc-2438a5933b0f5db1</span><br>Discusses agreed damages and Sections 73/74.</p></div>
    <button class="btn secondary" data-query="Q09">Search this path with Q09</button>
    <p class="small-note" style="margin-top:12px">The graph is a compact source-linked demonstration. It is not a complete legal knowledge graph.</p>`;
}

function renderReranker() {
  const data = state.reranker;
  const rows = data.results || [];
  return `${pageHeading("FROZEN PUBLIC EVALUATION · Q01–Q09", "Reranker comparison", "These are recorded evaluation results from the local training run. Public queries use the same Hybrid candidate pool; the trained Python model is not executed in this static demo.")}
    <div class="three-col">
      <div class="metric"><b>${pct(data.hybrid_average_recall)}</b><span>Hybrid average Recall@5</span></div>
      <div class="metric"><b>${Number(data.hybrid_average_mrr).toFixed(3)}</b><span>Hybrid average MRR@5</span></div>
      <div class="metric"><b>${Number(data.reranked_average_mrr).toFixed(3)}</b><span>Reranked average MRR@5</span></div>
    </div>
    <div class="panel"><h3>Per-question scores</h3>${table(["Query","Hybrid Recall@5","Hybrid MRR@5","Reranked Recall@5","Reranked MRR@5"], rows.map((r) => [r.query_id, pct(r.hybrid_recall_mrr[0]), Number(r.hybrid_recall_mrr[1]).toFixed(3), pct(r.reranked_recall_mrr[0]), Number(r.reranked_recall_mrr[1]).toFixed(3)]))}</div>
    <p class="small-note">The reranker did not outperform Hybrid on every question. These metrics use known positive anchors and are not an exhaustive relevance inventory.</p>`;
}

function table(headers, rows) {
  return `<div class="table-wrap"><table><thead><tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

function renderIntake() {
  const statute = state.docs.find((d) => d.document_id === "statute-contract-extract");
  const excerpt = statute ? makeSnippet(statute.text, "Section 74 reasonable compensation penalty", 700) : "";
  return `${pageHeading("PUBLIC DOCUMENT LIBRARY", "Browse searchable sources", "The hosted demo includes public legal-corpus records only. Private matter PDFs and scanned client documents are intentionally not uploaded.")}
    <div class="stats"><div class="stat"><strong>${state.manifest.public_corpus_records}</strong><span>public corpus records</span></div><div class="stat"><strong>0</strong><span>private matter files deployed</span></div><div class="stat"><strong>0</strong><span>meeting transcripts deployed</span></div></div>
    <div class="panel"><span class="pill">STATUTORY EXTRACT · SOURCE SNAPSHOT</span><h2 style="margin-top:12px">${escapeHtml(statute?.title || "Indian Contract Act extract")}</h2><p>${escapeHtml(excerpt)}</p><div class="small-note">Document ID: statute-contract-extract · Source offsets are relative to the supplied text · Check the original source for context.</div></div>
    <div class="panel"><h3>Search the library</h3><div class="searchbox"><input id="intakeSearch" placeholder="Filter by title or legal topic"><button class="btn" id="intakeSearchBtn">Find sources</button></div><div id="intakeResults" style="margin-top:14px"></div></div>`;
}

function renderEvidence() {
  return `${pageHeading("PRIVACY-SAFE DEPLOYMENT", "Evidence review", "Private client evidence is intentionally unavailable in this public Vercel demo. Use the local Vaidh build for matter-scoped documents and source-cited comparison.")}
    <div class="toast">Public demo mode: this deployment does not contain Client A/B documents, invoice references, meeting notes, private claim checks, or derived predictions.</div>
    <div class="two-col"><div class="panel"><span class="pill">AVAILABLE</span><h3 style="margin-top:12px">Public-source evidence</h3><p>Search public judgments and statutory extracts. Results show the source record ID, metadata, excerpt, and offsets into the supplied corpus text.</p><button class="btn secondary" data-nav="search">Open legal search</button></div>
    <div class="panel"><span class="pill">LOCAL ONLY</span><h3 style="margin-top:12px">Matter comparison &amp; claim checks</h3><p>Payment claims, revision history, and client citations are kept in the local app and are not available on this public URL.</p></div></div>`;
}

function renderMeetings() {
  return `${pageHeading("LOCAL MODEL NOT EXPOSED", "Meeting roles & minutes", "The contextual classifier and transcripts remain in the local project. No Client A meeting transcript, prediction, or generated minutes are shipped to Vercel.")}
    <div class="panel"><h2>Why this section is limited</h2><p>Meeting annotations include a private Client A evaluation meeting. To avoid exposing its content or derived outputs, the static deployment provides no transcript viewer or minutes endpoint.</p><p>The local project retains the train/dev/public-evaluation workflow, per-class metrics, and prediction artifacts for evaluation.</p><span class="pill">TRANSCRIPTS EXCLUDED · PREDICTIONS EXCLUDED</span></div>`;
}

function renderReliability() {
  const m = state.manifest;
  return `${pageHeading("DEPLOYMENT SCOPE", "Reliability & privacy", "A read-only static app with public-source search. It has no login, backend, client scope switch, or private-data cache.")}
    <div class="three-col"><div class="metric"><b>${m.private_matter_files_included ? "Review" : "0"}</b><span>private matter files included</span></div><div class="metric"><b>${m.meeting_transcripts_or_predictions_included ? "Review" : "0"}</b><span>meeting sources or predictions included</span></div><div class="metric"><b>${m.public_corpus_records}</b><span>public corpus records indexed</span></div></div>
    <div class="panel"><h3>Deployment manifest</h3>${table(["Check","Result"], [
      ["Private matter files", m.private_matter_files_included ? "Included" : "Excluded"],
      ["Meeting transcripts and predictions", m.meeting_transcripts_or_predictions_included ? "Included" : "Excluded"],
      ["Matter-specific Q10 query", m.private_query_q10_included ? "Included" : "Excluded"],
      ["Application runtime", m.runtime],
      ["Authentication", "Not provided — public read-only demo"]
    ])}</div><div class="panel"><h3>Important</h3><p>Do not enter personal or confidential information. Hosted search runs in the browser over the public source snapshot. It is an educational research aid, not legal advice or a guarantee of current law.</p></div>`;
}

function bindView() {
  $("#searchBtn")?.addEventListener("click", () => search($("#question").value, {
    court: $("#court").value, type: $("#type").value, date: $("#date").value
  }));
  $("#question")?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") $("#searchBtn").click();
  });
  $("#preset")?.addEventListener("change", (event) => {
    const q = state.queries.find((item) => item.query_id === event.target.value);
    if (q) $("#question").value = q.question;
  });
  document.querySelectorAll("[data-query]").forEach((button) => button.addEventListener("click", () => {
    const q = state.queries.find((item) => item.query_id === button.dataset.query);
    if (q) { setView("search"); state.last = null; render(); $("#question").value = q.question; }
  }));
  document.querySelectorAll("[data-nav]").forEach((button) => button.addEventListener("click", () => setView(button.dataset.nav)));
  $("#intakeSearchBtn")?.addEventListener("click", () => {
    const term = $("#intakeSearch").value.toLowerCase().trim();
    const matches = state.docs.filter((doc) => `${doc.title} ${doc.document_type} ${doc.text}`.toLowerCase().includes(term)).slice(0, 8);
    $("#intakeResults").innerHTML = matches.length
      ? `<div class="result-grid">${matches.map((row) => `<article class="result-card"><span class="doc-id">${escapeHtml(row.document_id)}</span><h3>${escapeHtml(row.title)}</h3><div class="meta">${escapeHtml(row.court || "Court not stated")} · ${escapeHtml(row.decision_date || "Date not stated")}</div><p class="small-note">${escapeHtml(makeSnippet(row.text, term || "legal", 230))}</p></article>`).join("")}</div>`
      : `<div class="empty">No source records found.</div>`;
  });
  $("#intakeSearch")?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") $("#intakeSearchBtn").click();
  });
}

async function start() {
  try {
    const [docs, queries, refs, reranker, manifest] = await Promise.all([
      fetch("/public/documents.json").then((r) => r.json()),
      fetch("/public/queries.json").then((r) => r.json()),
      fetch("/public/references.json").then((r) => r.json()),
      fetch("/public/reranker-evaluation.json").then((r) => r.json()),
      fetch("/public/manifest.json").then((r) => r.json())
    ]);
    state.docs = docs;
    state.queries = queries;
    state.refs = refs;
    state.reranker = reranker;
    state.manifest = manifest;
    setStatus(`Public demo ready · ${manifest.public_corpus_records} records · private data excluded`);
    render();
  } catch (error) {
    setStatus(`Could not load public demo data: ${error.message}`, true);
    viewRoot.innerHTML = `<div class="error-box">Demo data failed to load. Reload the page or contact the site owner.</div>`;
  }
}

$("#navigation").addEventListener("click", (event) => {
  const button = event.target.closest("[data-view]");
  if (button) setView(button.dataset.view);
});
start();
