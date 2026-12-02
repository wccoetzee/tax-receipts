import { CONFIG } from "./config.js";
import { CATEGORIES, CATEGORY_BY_ID, BUCKETS, financialYear } from "./categories.js";
import { loadImage, processImage, canvasToBlob, aiBase64, makePdf } from "./image.js";
import { saveDraft, loadDraft, clearDraft, queuePut, queueAll, queueDelete, keepStorage } from "./store.js";

const DEMO = new URLSearchParams(location.search).has("demo");
const G = DEMO ? await import("./demo.js") : await import("./google.js");
const AI = DEMO ? { readReceipt: G.readReceipt, MODELS: [{ id: "demo", label: "Demo (fake AI)" }], AiError: Error } : await import("./ai.js");

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = (n) => (Number(n) || 0).toLocaleString("en-AU", { style: "currency", currency: "AUD" });
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const uid = () => Math.random().toString(36).slice(2, 8);
const today = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD in local time

const device = {
  get: () => { try { return JSON.parse(localStorage.getItem("tr.device") || "{}"); } catch { return {}; } },
  set: (v) => localStorage.setItem("tr.device", JSON.stringify(v)),
};

let settings = { job: "", business: "", gst: false, reimbursed: "", people: "" };
let draft = null; // { photos: [{ blob, rotate }], scan, hint, step, review, fileId, fileUrl }
let saveArmed = false;
let needSignin = false; // receipts are waiting but the Google sign-in has run out
let syncing = false;

const online = () => DEMO || navigator.onLine;
const cachedSettings = () => { try { return JSON.parse(localStorage.getItem("tr.settings")) || settings; } catch { return settings; } };
const cacheSettings = (s) => { try { localStorage.setItem("tr.settings", JSON.stringify(s)); } catch {} };

// ---------- UI helpers ----------

function show(screen) {
  document.querySelectorAll(".screen").forEach((s) => (s.hidden = s.id !== "screen-" + screen));
  $("backBtn").hidden = !["settings"].includes(screen);
  $("settingsBtn").hidden = ["signin", "settings"].includes(screen);
  window.scrollTo(0, 0);
}
function busy(msg) { $("busyMsg").textContent = msg; $("busy").hidden = false; }
function idle() { $("busy").hidden = true; }
let toastTimer;
function toast(msg, error = false) {
  const t = $("toast");
  t.textContent = msg; t.className = "toast" + (error ? " error" : ""); t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), error ? 7000 : 3500);
}

async function handleError(e) {
  idle();
  if (e instanceof G.AuthError) {
    if (draft) await saveDraft(draft);
    showSignin("Google sign-in lasts one hour, then needs a quick renew. Tap the button. Anything you were working on is kept.");
    return;
  }
  if (e instanceof G.OfflineError) { updateNetUi(); toast("You're offline. Anything you save is kept on this device and uploads when you're back online."); return; }
  console.error(e);
  toast(e.message || String(e), true);
}

function people() {
  const list = (settings.people || "").split(",").map((s) => s.trim()).filter(Boolean);
  return list.length ? list : ["Me"];
}
function fillSelect(sel, options, value) {
  sel.innerHTML = options.map((o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join("");
  if (value !== undefined) sel.value = value;
}

// ---------- Sign in ----------

function showSignin(msg) {
  show("signin");
  $("signinMsg").textContent = msg || "";
}

$("signinBtn").onclick = () => {
  if (!DEMO && CONFIG.GOOGLE_CLIENT_ID.startsWith("PASTE_")) {
    $("signinMsg").textContent = "Setup is not finished: the Google Client ID is missing in js/config.js (SETUP.md, Part 2).";
    return;
  }
  let hint = "";
  try { hint = JSON.parse(localStorage.getItem("tr.driveIds") || "{}").email || ""; } catch {}
  G.signIn(hint);
};

// ---------- Home ----------

async function goHome() {
  show("home");
  const l = G.links();
  $("sheetLink").href = l.sheetUrl;
  $("folderLink").href = l.folderUrl;
  const d = device.get();
  const missing = [];
  if (!d.apiKey && !DEMO) missing.push("add a Claude API key so receipts are read for you (or add them by hand)");
  if (!settings.job || !settings.business) missing.push("describe your job and your ABN business so the sorting is accurate");
  $("setupNudge").hidden = !missing.length;
  $("setupNudge").innerHTML = missing.length ? `<b>Finish setup in ⚙ Settings:</b> ${missing.map(esc).join("; ")}.` : "";
  renderOutbox();
  await refreshLists();
}

async function refreshLists() {
  if (!online()) {
    $("totals").innerHTML = `<p class="muted small">You're offline. Totals and recent items update when you're back online.</p>`;
    return;
  }
  try {
    const [rows, recent] = await Promise.all([G.totals(), G.listRecent(30)]);
    const fy = "FY" + financialYear(today());
    const sum = { [BUCKETS.JOB]: 0, [BUCKETS.ABN]: 0, [BUCKETS.OTHER]: 0 };
    let askCount = 0, items = 0, spent = 0;
    for (const r of rows) {
      if (String(r[1]).replace(/^'/, "") !== fy) continue;
      items++; spent += Number(r[4]) || 0;
      if (r[7] in sum) sum[r[7]] += Number(r[10]) || 0;
      if (r[11] === "Yes") askCount++;
    }
    $("totals").innerHTML = `
      <div class="total"><div class="k">${esc(fy)} items</div><div class="v">${items}</div><div class="k">${money(spent)} spent</div></div>
      <div class="total"><div class="k"><span class="pill b-JOB">Job</span> claimable</div><div class="v">${money(sum[BUCKETS.JOB])}</div></div>
      <div class="total"><div class="k"><span class="pill b-ABN">ABN</span> claimable</div><div class="v">${money(sum[BUCKETS.ABN])}</div></div>
      <div class="total"><div class="k"><span class="pill b-OTHER">Other</span> deductions</div><div class="v">${money(sum[BUCKETS.OTHER])}</div></div>
      <div class="total"><div class="k"><span class="pill b-ASK">Ask accountant</span></div><div class="v">${askCount}</div><div class="k">items flagged</div></div>`;
    const bucketKey = (b) => Object.keys(BUCKETS).find((k) => BUCKETS[k] === b) || "PRIVATE";
    $("recent").innerHTML = recent.length ? recent.map((r) => {
      const link = r["Drive file ID"] ? `<a href="${DEMO ? "#" : "https://drive.google.com/file/d/" + esc(r["Drive file ID"]) + "/view"}" target="_blank" rel="noopener">receipt ↗</a>` : "";
      return `<div class="r"><div>${esc(r["Supplier"])}: ${esc(r["Item"])}</div><div class="amt">${money(r["Amount (inc GST)"])}</div>
        <div class="meta"><span class="pill b-${bucketKey(r["Bucket"])}">${esc(r["Bucket"] || "?")}</span><span>${esc(r["Category"])}</span><span>${esc(r["Date"])}</span><span>${esc(r["Person"])}</span>${link}</div></div>`;
    }).join("") : `<p class="muted small">Nothing yet. Scan your first receipt.</p>`;
  } catch (e) { handleError(e); }
}

$("refreshBtn").onclick = refreshLists;
// "Live" across devices: re-read the Sheet whenever you come back to the app.
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  if (!$("screen-home").hidden) refreshLists();
  syncQueue();
});

$("xlsxBtn").onclick = async () => {
  try {
    busy("Making an Excel copy…");
    const { blob, name } = await G.exportXlsx();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    idle(); toast("Excel copy downloaded, and saved in your Drive folder.");
  } catch (e) { handleError(e); }
};

// ---------- Capture ----------

async function addPhotos(files) {
  if (!files?.length) return;
  if (!draft) draft = { photos: [], scan: true, hint: "", step: "capture" };
  for (const f of files) draft.photos.push({ blob: f, rotate: 0 });
  draft.step = "capture";
  await saveDraft(draft);
  renderCapture();
}

for (const id of ["cameraInput", "fileInput", "cameraInput2", "fileInput2"]) {
  $(id).addEventListener("change", async (ev) => {
    const files = [...ev.target.files]; ev.target.value = "";
    await addPhotos(files);
  });
}

async function renderCapture() {
  show("capture");
  $("scanToggle").checked = draft.scan !== false;
  $("hintInput").value = draft.hint || "";
  const wrap = $("thumbs");
  wrap.innerHTML = "";
  for (const [i, p] of draft.photos.entries()) {
    try {
      const img = await loadImage(p.blob);
      const c = processImage(img, { rotate: p.rotate, scan: draft.scan !== false, maxEdge: 480 });
      const div = document.createElement("div");
      div.className = "thumb";
      div.innerHTML = `<img alt="Page ${i + 1}" src="${c.toDataURL("image/jpeg", 0.7)}"><div class="tools">
        <button class="btn small" data-rot="${i}" aria-label="Rotate">⟳</button><button class="btn small" data-del="${i}" aria-label="Remove">✕</button></div>`;
      wrap.appendChild(div);
    } catch (e) { toast(e.message, true); }
  }
  $("readBtn").disabled = !draft.photos.length;
  $("laterBtn").disabled = !draft.photos.length;
  updateNetUi();
}

$("thumbs").addEventListener("click", async (ev) => {
  const rot = ev.target.closest("[data-rot]"), del = ev.target.closest("[data-del]");
  if (rot) draft.photos[+rot.dataset.rot].rotate = (draft.photos[+rot.dataset.rot].rotate + 90) % 360;
  else if (del) draft.photos.splice(+del.dataset.del, 1);
  else return;
  await saveDraft(draft); renderCapture();
});
$("scanToggle").onchange = async () => { draft.scan = $("scanToggle").checked; await saveDraft(draft); renderCapture(); };
$("hintInput").onchange = () => { draft.hint = $("hintInput").value; saveDraft(draft); };
$("cancelCapture").onclick = discardDraft;

async function fullCanvases(d = draft) {
  const out = [];
  for (const p of d.photos) out.push(processImage(await loadImage(p.blob), { rotate: p.rotate, scan: d.scan !== false }));
  return out;
}

// "Save for later": keep the photos on this device. The AI reads them when you open them again online.
$("laterBtn").onclick = async () => {
  draft.hint = $("hintInput").value;
  try {
    await queuePut({ id: "Q" + Date.now() + uid(), created: Date.now(), state: "toread", draft: { photos: draft.photos, scan: draft.scan, hint: draft.hint } });
  } catch (e) { return toast("Could not save on this device: " + (e.message || e), true); }
  draft = null; await clearDraft();
  toast("Kept on this device. Open it from the home screen to read it when you're online.");
  goHome();
};

$("readBtn").onclick = async () => {
  draft.hint = $("hintInput").value;
  const d = device.get();
  if (!online()) {
    startReview(null);
    return;
  }
  if (!DEMO && !d.apiKey) {
    toast("No Claude API key on this device, so please fill in the items yourself (or add a key in Settings).");
    startReview(null);
    return;
  }
  try {
    busy("Reading the receipt… this takes 10 to 40 seconds");
    const canvases = await fullCanvases();
    const { data } = await AI.readReceipt({
      apiKey: d.apiKey, model: d.model || "claude-opus-5-5",
      images: canvases.map(aiBase64), profile: { ...settings, hint: draft.hint },
    });
    idle();
    startReview(data);
  } catch (e) {
    idle();
    toast((e.message || String(e)) + " You can fill in the items by hand below.", true);
    startReview(null);
  }
};

// ---------- Review ----------

function newItem(over = {}) {
  return { id: uid(), description: "", amount: 0, gst: 0, cat: "ask_accountant", pct: 0, reason: "", confidence: "", question: "", options: [], answer: "", flag: false, ...over };
}

function startReview(data) {
  const d = device.get();
  const r = {
    supplier: data?.supplier || "", date: /^\d{4}-\d{2}-\d{2}$/.test(data?.date || "") ? data.date : today(),
    total: round2(data?.total), gst: round2(data?.gst_total), abn: data?.supplier_abn || "",
    person: d.defaultPerson || people()[0], notes: data?.notes || "", legible: data ? data.is_legible !== false : true, ai: !!data,
    items: (data?.items || []).map((it) => newItem({
      description: it.description, amount: round2(it.amount), gst: round2(it.gst),
      cat: CATEGORY_BY_ID[it.suggested_category] ? it.suggested_category : "ask_accountant",
      pct: Math.max(0, Math.min(100, Math.round(it.suggested_claim_percent))), reason: it.reason, confidence: it.confidence,
      question: it.question || "", options: (it.answer_options || []).filter((o) => CATEGORY_BY_ID[o.category]),
    })),
  };
  if (!r.items.length) r.items.push(newItem({ cat: "private" }));
  draft = draft || { photos: [], scan: true, hint: "" };
  draft.review = r; draft.step = "review";
  saveDraft(draft);
  renderReview();
}

$("manualBtn").onclick = () => { draft = { photos: [], scan: true, hint: "", step: "review" }; startReview(null); };

function renderReview() {
  show("review");
  saveArmed = false;
  $("saveBtn").textContent = "Save to Google Sheet";
  const r = draft.review;
  $("rSupplier").value = r.supplier; $("rDate").value = r.date; $("rTotal").value = r.total || "";
  $("rGst").value = r.gst || ""; $("rAbn").value = r.abn;
  fillSelect($("rPerson"), people().map((p) => ({ value: p, label: p })), r.person);
  const notes = [];
  if (r.ai && !r.legible) notes.push("The AI could not read this photo well. Check every field, or retake the photo.");
  if (r.notes) notes.push("AI note: " + r.notes);
  if (!online()) notes.push("You're offline. Fill in the items and tap Save: the receipt is kept on this device and uploads by itself when you're back online.");
  if (!r.ai) notes.push(draft.photos.length ? "Fill in the items from your photo. Each item gets its own category." : "No photo: fill in the details by hand. Keep the paper receipt or email as your record.");
  $("reviewNotice").hidden = !notes.length;
  $("reviewNotice").innerHTML = notes.map(esc).join("<br>");
  renderItems();
}

const catOptions = CATEGORIES.map((c) => ({ value: c.id, label: c.label }));

function renderItems() {
  const r = draft.review;
  $("items").innerHTML = r.items.map((it, i) => {
    const c = CATEGORY_BY_ID[it.cat];
    const q = it.question ? `<div class="question ${it.answer ? "done" : ""}"><p>❓ ${esc(it.question)}</p><div class="options">
        ${it.options.map((o, j) => `<button class="btn small ${it.answer === o.label ? "chosen" : ""}" data-ans="${i}:${j}">${esc(o.label)}</button>`).join("")}
        <button class="btn small ${it.answer === "Not sure" ? "chosen" : ""}" data-ans="${i}:ask">Not sure: ask my accountant</button></div></div>` : "";
    return `<div class="item b-${c.bucket}" data-i="${i}">
      <div class="top">
        <label class="desc"><span class="mini-label">Item</span><input type="text" data-f="description" value="${esc(it.description)}"></label>
        <label><span class="mini-label">Amount inc GST</span><input type="number" step="0.01" inputmode="decimal" data-f="amount" value="${it.amount}"></label>
        <label><span class="mini-label">GST</span><input type="number" step="0.01" inputmode="decimal" data-f="gst" value="${it.gst}"></label>
      </div>
      ${q}
      <div class="catrow">
        <label><span class="mini-label">Category <span class="pill b-${c.bucket}">${esc(BUCKETS[c.bucket])}</span></span>
          <select data-f="cat">${catOptions.map((o) => `<option value="${o.value}" ${o.value === it.cat ? "selected" : ""}>${esc(o.label)}</option>`).join("")}</select></label>
        <label><span class="mini-label">Claim %</span><input type="number" min="0" max="100" step="1" inputmode="numeric" data-f="pct" value="${it.pct}"></label>
      </div>
      <div class="reason">${it.reason ? "🤖 " + esc(it.reason) + (it.confidence ? ` (${esc(it.confidence)} confidence)` : "") : esc(c.help)}</div>
      <label class="check small"><input type="checkbox" data-f="flag" ${it.flag ? "checked" : ""}> Also flag for my accountant</label>
      <div class="tools"><button class="btn small" data-split="${i}">Split job / business / private</button><button class="btn small" data-del="${i}">Remove item</button></div>
    </div>`;
  }).join("");
  updateSumCheck();
}

function updateSumCheck() {
  const r = draft.review;
  const sum = round2(r.items.reduce((a, it) => a + (Number(it.amount) || 0), 0));
  const total = round2(r.total);
  const el = $("sumCheck");
  if (!total) { el.textContent = `Items add up to ${money(sum)}.`; return; }
  const diff = round2(total - sum);
  el.innerHTML = Math.abs(diff) < 0.02 ? `✅ Items add up to the receipt total (${money(total)}).`
    : `⚠️ Items add up to ${money(sum)}, but the receipt total is ${money(total)} (difference ${money(diff)}). Fix an amount or add the missing item.`;
}

$("items").addEventListener("input", (ev) => {
  const box = ev.target.closest(".item"); if (!box) return;
  const it = draft.review.items[+box.dataset.i]; const f = ev.target.dataset.f;
  if (!f) return;
  if (f === "amount" || f === "gst") it[f] = Number(ev.target.value) || 0;
  else if (f === "pct") it.pct = Math.max(0, Math.min(100, Number(ev.target.value) || 0));
  else if (f === "flag") it.flag = ev.target.checked;
  else if (f === "cat") {
    it.cat = ev.target.value; it.pct = CATEGORY_BY_ID[it.cat].pct;
    if (it.question && !it.answer) it.answer = "(chose category)";
    renderItems(); saveDraft(draft); return;
  } else it[f] = ev.target.value;
  updateSumCheck(); saveDraft(draft);
});

$("items").addEventListener("click", (ev) => {
  const ans = ev.target.closest("[data-ans]"), split = ev.target.closest("[data-split]"), del = ev.target.closest("[data-del]");
  const items = draft.review.items;
  if (ans) {
    const [i, j] = ans.dataset.ans.split(":"); const it = items[+i];
    if (j === "ask") { it.answer = "Not sure"; it.cat = "ask_accountant"; it.pct = 0; it.flag = true; }
    else { const o = it.options[+j]; it.answer = o.label; it.cat = o.category; it.pct = Math.max(0, Math.min(100, Math.round(o.claim_percent))); }
  } else if (split) {
    // Split one item's cost into two lines, e.g. a laptop that is part job, part business.
    const i = +split.dataset.split, it = items[i];
    const half = round2(it.amount / 2), halfGst = round2(it.gst / 2);
    const copy = newItem({ ...it, id: uid(), amount: round2(it.amount - half), gst: round2(it.gst - halfGst), question: "", options: [], answer: "",
      cat: "private", reason: `Split from "${it.description}". Set this part's amount and category.` });
    copy.pct = CATEGORY_BY_ID[copy.cat].pct;
    it.amount = half; it.gst = halfGst;
    items.splice(i + 1, 0, copy);
    toast("Split into two lines. Set the amount for each part, so they add up to the cost.");
  } else if (del) {
    items.splice(+del.dataset.del, 1);
    if (!items.length) items.push(newItem({ cat: "private" }));
  } else return;
  saveDraft(draft); renderItems();
});

$("addItemBtn").onclick = () => { draft.review.items.push(newItem({ cat: "private" })); saveDraft(draft); renderItems(); };
for (const [id, key, num] of [["rSupplier", "supplier"], ["rDate", "date"], ["rTotal", "total", 1], ["rGst", "gst", 1], ["rAbn", "abn"], ["rPerson", "person"]]) {
  $(id).addEventListener("input", () => { draft.review[key] = num ? Number($(id).value) || 0 : $(id).value; if (num) updateSumCheck(); saveDraft(draft); });
}
$("cancelReview").onclick = discardDraft;

async function discardDraft() {
  if (draft && (draft.photos.length || draft.review) && !window.confirm("Discard this receipt? Nothing will be saved.")) return;
  draft = null; await clearDraft(); goHome();
}

function safeName(s) { return String(s).replace(/[\\/:*?"<>|#%]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60); }

$("saveBtn").onclick = async () => {
  const r = draft.review;
  if (!r.supplier.trim()) return toast("Please enter the supplier.", true);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date)) return toast("Please enter the date.", true);
  if (!r.items.some((it) => it.description.trim() || it.amount)) return toast("Please add at least one item.", true);
  const open = r.items.filter((it) => it.question && !it.answer);
  if (open.length && !saveArmed) {
    saveArmed = true;
    $("saveBtn").textContent = "Save anyway";
    toast(`${open.length} question(s) not answered. If you save now, those items go to "Ask accountant". Tap Save anyway to continue.`);
    return;
  }
  draft.receiptId = draft.receiptId || newReceiptId(r.date);
  if (!online()) return keepForLater();
  if (!DEMO && G.minutesLeft() < 5) {
    await saveDraft(draft);
    showSignin("Your Google sign-in is about to expire. Tap the button to renew it, then tap Save again. Your receipt is kept.");
    return;
  }
  try {
    const n = await uploadReceipt(draft, (d) => saveDraft(d), true);
    idle();
    draft = null; await clearDraft();
    toast(`Saved ${n} item(s).`);
    goHome();
  } catch (e) {
    if (e instanceof G.OfflineError) { idle(); return keepForLater(); }
    handleError(e);
  }
};

function newReceiptId(date) { return "R" + date.replace(/-/g, "") + "-" + uid().slice(0, 4).toUpperCase(); }

// The connection is gone: keep the finished receipt on this device. It uploads by itself later.
async function keepForLater() {
  try {
    await queuePut({ id: "Q" + Date.now() + uid(), created: Date.now(), state: "ready", draft });
  } catch (e) { return toast("Could not save on this device, so please keep this screen open and try again online. (" + (e.message || e) + ")", true); }
  draft = null; await clearDraft();
  toast("You're offline, so it's saved on this device. It uploads by itself when you're back online.");
  goHome();
}

// Uploads one finished receipt: PDF to Drive, then one row per item to the Sheet.
// Safe to retry: the PDF is never uploaded twice, and rows are never added twice.
async function uploadReceipt(d, persist, showBusy) {
  const r = d.review;
  const step = (m) => showBusy && busy(m);
  const fy = financialYear(r.date);
  d.receiptId = d.receiptId || newReceiptId(r.date);
  if (d.photos.length && !d.fileId) {
    step("Making the PDF…");
    const pdf = makePdf(await fullCanvases(d));
    step("Uploading to Google Drive…");
    const folder = await G.receiptsFolderFor(fy);
    const name = safeName(`${r.date} ${r.supplier} ${money(r.total || 0)} ${d.receiptId}`) + ".pdf";
    const f = await G.uploadFile(pdf, name, folder);
    d.fileId = f.id;
    d.fileUrl = DEMO ? f.webViewLink : `https://drive.google.com/file/d/${f.id}/view`;
    await persist(d); // if the next step fails, a retry will not upload a second copy
  }
  step("Adding to your Google Sheet…");
  const added = new Date().toISOString().replace("T", " ").slice(0, 16) + " " + (navigator.userAgentData?.platform || navigator.platform || "");
  const lines = r.items.filter((it) => it.description.trim() || it.amount).map((it, n) => {
    const unanswered = it.question && !it.answer;
    const cat = unanswered ? CATEGORY_BY_ID.ask_accountant : CATEGORY_BY_ID[it.cat];
    const notes = [];
    if (it.reason) notes.push("AI: " + it.reason);
    if (it.question) notes.push(`Q: ${it.question} A: ${it.answer || "not answered"}`);
    if (unanswered) notes.push("Best guess was " + CATEGORY_BY_ID[it.cat].label + " at " + it.pct + "%");
    return {
      date: r.date, fy: "FY" + fy, supplier: r.supplier.trim(), item: it.description.trim() || "(item)",
      amount: round2(it.amount), gst: round2(it.gst), categoryLabel: cat.label, bucket: BUCKETS[cat.bucket], ret: cat.ret,
      pct: unanswered ? 0 : it.pct, ask: unanswered || it.flag || cat.id === "ask_accountant", notes: notes.join(" | "),
      fileUrl: d.fileUrl || "", fileId: d.fileId || "", person: r.person, abn: r.abn,
      receiptId: d.receiptId, lineId: d.receiptId + "-" + (n + 1), added,
    };
  });
  // If an earlier try was cut off after Google got the rows, don't add them again.
  if (d.appendTried && await G.hasReceipt(d.receiptId)) return lines.length;
  d.appendTried = true; await persist(d);
  await G.appendLines(lines);
  return lines.length;
}

// ---------- Offline: receipts kept on this device ----------

function updateNetUi() {
  const off = !online();
  $("offlineBadge").hidden = !off;
  $("captureOffline").hidden = !off;
  $("readBtn").textContent = off ? "Fill in by hand ›" : "Read receipt ›";
  $("laterBtn").classList.toggle("primary", off);
  $("readBtn").classList.toggle("primary", !off);
}

async function renderOutbox() {
  const box = $("outbox");
  const list = await queueAll();
  box.hidden = !list.length;
  if (!list.length) return;
  const off = !online();
  const head = off ? "📴 You're offline. These upload when you're back online."
    : needSignin ? "Your Google sign-in has run out. Sign in to upload these."
    : syncing ? "Uploading…" : "Waiting on this device.";
  box.innerHTML = `<h2>Saved on this device (${list.length})</h2><p class="small">${esc(head)}</p>
    ${needSignin && !off ? `<button class="btn primary" data-q="signin">Sign in to upload</button>` : ""}
    ${list.map((e) => {
      const r = e.draft.review;
      const when = new Date(e.created).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
      const label = e.state === "ready"
        ? `${esc(r.supplier)}, ${money(r.total || r.items.reduce((a, it) => a + (Number(it.amount) || 0), 0))} (${esc(r.date)}): ready to upload`
        : `📷 Photo taken ${esc(when)} (${e.draft.photos.length} page${e.draft.photos.length > 1 ? "s" : ""}): waiting to be read`;
      const btns = e.state === "ready"
        ? (off || needSignin ? "" : `<button class="btn small" data-q="sync">Upload now</button>`)
        : `<button class="btn small primary" data-q="open:${e.id}">${off ? "Open" : "Read now"}</button>`;
      return `<div class="outbox-row"><span class="small">${label}${e.error ? `<br><span class="muted">Last try: ${esc(e.error)}</span>` : ""}</span>
        <span class="btns">${btns}<button class="btn small" data-q="del:${e.id}">Remove</button></span></div>`;
    }).join("")}`;
}

$("outbox").addEventListener("click", async (ev) => {
  const b = ev.target.closest("[data-q]"); if (!b) return;
  const [act, id] = b.dataset.q.split(":");
  if (act === "signin") return G.signIn(G.links().email || "");
  if (act === "sync") return syncQueue();
  const e = (await queueAll()).find((x) => x.id === id); if (!e) return renderOutbox();
  if (act === "del") {
    if (!window.confirm("Remove this receipt from this device? It has NOT been uploaded, so it will be lost.")) return;
    await queueDelete(id); return renderOutbox();
  }
  if (act === "open") {
    // Move it back to being the receipt you're working on, then read it (or fill it in).
    draft = { ...e.draft, step: "capture" };
    await saveDraft(draft);
    await queueDelete(id);
    renderCapture();
  }
});

// Uploads every finished receipt kept on this device. Runs on start, when the internet comes
// back, and when you return to the app. Rows from all devices simply add to the one Sheet,
// so nothing has to be merged by hand.
async function syncQueue() {
  if (DEMO || syncing || !online() || !G.isSetUp()) return;
  syncing = true; // set before any await, so two triggers at once can never upload the same receipt twice
  let done = 0;
  try {
    const ready = (await queueAll()).filter((e) => e.state === "ready");
    if (!ready.length) { needSignin = false; return; }
    if (G.minutesLeft() < 3) { needSignin = true; return; }
    needSignin = false;
    if (!$("screen-home").hidden) renderOutbox();
    for (const e of ready) {
      try {
        await uploadReceipt(e.draft, () => queuePut(e), false);
        await queueDelete(e.id); done++;
      } catch (err) {
        if (err instanceof G.AuthError) { needSignin = true; break; }
        if (err instanceof G.OfflineError) break;
        e.error = err.message || String(err); await queuePut(e).catch(() => {});
      }
    }
  } finally {
    syncing = false;
    if (done) toast(`Uploaded ${done} receipt(s) that were saved on this device.`);
    if (!$("screen-home").hidden) { renderOutbox(); if (done) refreshLists(); }
  }
}

window.addEventListener("online", () => { updateNetUi(); if (!$("screen-home").hidden) { renderOutbox(); refreshLists(); } syncQueue(); });
window.addEventListener("offline", () => { updateNetUi(); if (!$("screen-home").hidden) { renderOutbox(); refreshLists(); } });

// ---------- Settings ----------

function openSettings() {
  show("settings");
  $("sJob").value = settings.job; $("sBusiness").value = settings.business; $("sReimbursed").value = settings.reimbursed;
  $("sGst").checked = !!settings.gst; $("sPeople").value = settings.people;
  const d = device.get();
  $("sKey").value = d.apiKey || "";
  fillSelect($("sModel"), AI.MODELS.map((m) => ({ value: m.id, label: m.label })), d.model || AI.MODELS[0].id);
  fillSelect($("sDefaultPerson"), people().map((p) => ({ value: p, label: p })), d.defaultPerson || people()[0]);
  const l = G.links();
  $("accountInfo").textContent = (DEMO ? "Demo mode. " : "") + "Signed in as " + (l.email || "your Google account") + ".";
}
$("settingsBtn").onclick = openSettings;
$("backBtn").onclick = goHome;
$("saveSettingsBtn").onclick = async () => {
  const s = { job: $("sJob").value.trim(), business: $("sBusiness").value.trim(), reimbursed: $("sReimbursed").value.trim(), gst: $("sGst").checked, people: $("sPeople").value.trim() };
  try { busy("Saving…"); await G.saveSettings(s); settings = s; cacheSettings(s); idle(); toast("Saved for all your devices."); openSettings(); }
  catch (e) { handleError(e); }
};
$("saveDeviceBtn").onclick = () => {
  const key = $("sKey").value.trim();
  if (key && !key.startsWith("sk-ant-")) return toast("That does not look like a Claude API key. It starts with sk-ant-", true);
  device.set({ apiKey: key, model: $("sModel").value, defaultPerson: $("sDefaultPerson").value });
  toast("Saved on this device.");
};
$("signoutBtn").onclick = () => { G.signOut(); localStorage.removeItem("tr.device"); showSignin("Signed out. Your records stay in your Google Drive."); };

// ---------- Start ----------

async function start() {
  if (DEMO) { $("demoBadge").hidden = false; document.title = "Tax Receipts (demo)"; }
  if ("serviceWorker" in navigator && !DEMO) navigator.serviceWorker.register("sw.js").catch(() => {});
  keepStorage();
  updateNetUi();
  const r = G.handleRedirect();
  if (r?.error) return showSignin(r.error === "access_denied" ? "Sign-in was cancelled." : "Sign-in failed (" + r.error + "). Please try again.");
  // Offline (or sign-in run out while offline): still open, so receipts can be captured and kept.
  const canWorkOffline = !DEMO && G.isSetUp();
  if (G.minutesLeft() < 2 && !(canWorkOffline && !online())) return showSignin();
  try {
    if (online()) {
      busy("Opening your records…");
      await G.init();
      settings = await G.loadSettings();
      cacheSettings(settings);
      idle();
    } else {
      settings = cachedSettings();
    }
  } catch (e) {
    idle();
    if (!(e instanceof G.OfflineError && canWorkOffline)) return handleError(e);
    settings = cachedSettings();
    updateNetUi();
  }
  draft = await loadDraft();
  if (draft?.step === "review" && draft.review) { renderReview(); toast("Your unsaved receipt is back. Check it and tap Save."); }
  else if (draft?.photos?.length) renderCapture();
  else { draft = null; goHome(); }
  syncQueue();
}
start();
