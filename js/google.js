// Google Drive + Google Sheets backend.
//
// Sign-in uses the standard OAuth 2.0 redirect flow (not a popup), because popups are
// unreliable in an iPhone home-screen app. Scope is drive.file only: the app can see ONLY
// the files and folders it created itself, never the rest of your Drive.

import { CONFIG } from "./config.js";
import { CATEGORIES, BUCKETS } from "./categories.js";

const SCOPE = "https://www.googleapis.com/auth/drive.file";
const TOKEN_KEY = "tr.googleToken";
const IDS_KEY = "tr.driveIds";
const DRIVE = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";
const SHEETS = "https://sheets.googleapis.com/v4/spreadsheets";

export class AuthError extends Error {}
// No internet (or Google could not be reached). Receipts are then kept on the device.
export class OfflineError extends Error {}

// Column layout of the Transactions tab. Order matters: rows are written in this order.
export const HEADERS = [
  "Date", "Financial year", "Supplier", "Item", "Amount (inc GST)", "GST",
  "Category", "Bucket", "Tax return label", "Claim %", "Claimable $",
  "Ask accountant?", "Notes / reasons", "Receipt", "Person", "Supplier ABN",
  "Receipt ID", "Line ID", "Drive file ID", "Added",
];

// Settings tab layout. Row numbers are fixed because formulas point at them.
const SETTINGS_ROWS = [
  ["Setting", "Value", "What it is for"],
  ["My job", "", "Your employee job title and what you do. Helps the AI sort job expenses."],
  ["GST registered", "No", "Yes or No. If Yes, ABN claims use the GST-exclusive amount."],
  ["My ABN business", "", "What your ABN side business does. Helps the AI sort business expenses."],
  ["Employer reimburses", "", "Anything your employer pays back (so it is never claimed)."],
  ["People", "Me", "Names that can be chosen as 'Person' on a receipt."],
];
const SETTINGS_KEYS = { job: 2, gst: 3, business: 4, reimbursed: 5, people: 6 }; // row numbers

// ---------- Sign-in ----------

// Must match the "Authorized redirect URI" in Google Cloud exactly (with the trailing slash).
function redirectUri() {
  return location.origin + location.pathname.replace(/index\.html$/, "");
}

export function signIn(loginHint) {
  const state = crypto.randomUUID();
  sessionStorage.setItem("tr.oauthState", state);
  const p = new URLSearchParams({
    client_id: CONFIG.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(),
    response_type: "token",
    scope: SCOPE,
    include_granted_scopes: "true",
    state,
  });
  if (loginHint) p.set("login_hint", loginHint);
  location.assign("https://accounts.google.com/o/oauth2/v2/auth?" + p);
}

// Called once on page load. Picks up the token Google sends back in the URL.
export function handleRedirect() {
  if (!location.hash.includes("access_token") && !location.hash.includes("error=")) return null;
  const h = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, "", location.pathname + location.search);
  const expected = sessionStorage.getItem("tr.oauthState");
  sessionStorage.removeItem("tr.oauthState");
  if (h.get("error")) return { error: h.get("error") };
  if (!expected || h.get("state") !== expected) return { error: "state_mismatch" };
  const token = { access_token: h.get("access_token"), expires_at: Date.now() + Number(h.get("expires_in") || 3600) * 1000 };
  localStorage.setItem(TOKEN_KEY, JSON.stringify(token));
  return { ok: true };
}

function token() {
  try { return JSON.parse(localStorage.getItem(TOKEN_KEY) || "null"); } catch { return null; }
}

// Minutes left on the Google token (0 if none).
export function minutesLeft() {
  const t = token();
  return t ? Math.max(0, (t.expires_at - Date.now()) / 60000) : 0;
}

export function signOut() {
  const t = token();
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(IDS_KEY);
  if (t) fetch("https://oauth2.googleapis.com/revoke?token=" + encodeURIComponent(t.access_token), { method: "POST" }).catch(() => {});
}

async function gfetch(url, opts = {}) {
  const t = token();
  if (!t || t.expires_at < Date.now() + 30000) throw new AuthError("Google sign-in expired");
  let res;
  try {
    res = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: "Bearer " + t.access_token } });
  } catch {
    throw new OfflineError("No internet connection, so Google could not be reached.");
  }
  if (res.status === 401) { localStorage.removeItem(TOKEN_KEY); throw new AuthError("Google sign-in expired"); }
  if (!res.ok) {
    let msg = res.status + " " + res.statusText;
    try { const j = await res.json(); msg = j.error?.message || msg; } catch {}
    throw new Error("Google: " + msg);
  }
  return res;
}
const gjson = async (url, opts) => (await gfetch(url, opts)).json();
const jsonBody = (obj, method = "POST") => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(obj) });

// ---------- Drive helpers ----------

async function findByAppProp(key, value, mimeType, parentId) {
  let q = `appProperties has { key='taxapp' and value='${key}' } and trashed=false`;
  if (value) q += ` and appProperties has { key='taxval' and value='${value}' }`;
  if (mimeType) q += ` and mimeType='${mimeType}'`;
  if (parentId) q += ` and '${parentId}' in parents`;
  const r = await gjson(`${DRIVE}/files?q=${encodeURIComponent(q)}&fields=files(id,name,webViewLink)&orderBy=createdTime&spaces=drive`);
  return r.files[0] || null;
}

async function createFolder(name, parentId, key, value) {
  const appProperties = { taxapp: key };
  if (value) appProperties.taxval = value;
  return gjson(`${DRIVE}/files?fields=id,name,webViewLink`, jsonBody({
    name, mimeType: "application/vnd.google-apps.folder", parents: parentId ? [parentId] : undefined, appProperties,
  }));
}

async function findOrCreateFolder(name, parentId, key, value) {
  return (await findByAppProp(key, value, "application/vnd.google-apps.folder", parentId)) || createFolder(name, parentId, key, value);
}

// ---------- First-run setup: folder, receipts folder, spreadsheet ----------

export async function init() {
  let ids = null;
  try { ids = JSON.parse(localStorage.getItem(IDS_KEY) || "null"); } catch {}
  if (ids) {
    try {
      const f = await gjson(`${DRIVE}/files/${ids.sheetId}?fields=id,trashed`);
      if (!f.trashed) return ids;
    } catch (e) { if (e instanceof AuthError || e instanceof OfflineError) throw e; }
  }
  const root = await findOrCreateFolder(CONFIG.APP_FOLDER_NAME, null, "root");
  const receipts = await findOrCreateFolder("Receipts", root.id, "receipts");
  let sheet = await findByAppProp("db", null, "application/vnd.google-apps.spreadsheet");
  if (!sheet) sheet = await createSpreadsheet(root.id);
  const about = await gjson(`${DRIVE}/about?fields=user(emailAddress)`);
  ids = {
    rootId: root.id, receiptsId: receipts.id, sheetId: sheet.id,
    folderUrl: `https://drive.google.com/drive/folders/${root.id}`,
    sheetUrl: `https://docs.google.com/spreadsheets/d/${sheet.id}/edit`,
    email: about.user?.emailAddress || "",
  };
  localStorage.setItem(IDS_KEY, JSON.stringify(ids));
  return ids;
}

function ids() { try { return JSON.parse(localStorage.getItem(IDS_KEY)); } catch { return null; } }

async function createSpreadsheet(parentId) {
  const file = await gjson(`${DRIVE}/files?fields=id`, jsonBody({
    name: CONFIG.SHEET_NAME, mimeType: "application/vnd.google-apps.spreadsheet", parents: [parentId], appProperties: { taxapp: "db" },
  }));
  const id = file.id;
  const meta = await gjson(`${SHEETS}/${id}?fields=sheets.properties`);
  const firstId = meta.sheets[0].properties.sheetId;
  // Tab ids: 0 Transactions (renamed first tab), 1 Summary, 2 Ask accountant, 3 Categories, 4 Settings
  const add = (sheetId, title, index) => ({ addSheet: { properties: { sheetId, title, index } } });
  await gjson(`${SHEETS}/${id}:batchUpdate`, jsonBody({ requests: [
    { updateSpreadsheetProperties: { properties: { locale: "en_AU", timeZone: "Australia/Perth" }, fields: "locale,timeZone" } },
    { updateSheetProperties: { properties: { sheetId: firstId, title: "Transactions", gridProperties: { frozenRowCount: 1 } }, fields: "title,gridProperties.frozenRowCount" } },
    add(101, "Summary", 1), add(102, "Ask accountant", 2), add(103, "Categories", 3), add(104, "Settings", 4),
  ] }));

  const catRows = [["Category", "Bucket", "Tax return label", "What belongs here"],
    ...CATEGORIES.map((c) => [c.label, BUCKETS[c.bucket], c.ret, c.help])];
  const summary = [
    ["Totals by financial year, bucket and category. Updates by itself. Give this tab to your accountant."],
    [],
    [`=IFERROR(QUERY(Transactions!A1:T,"select B, H, G, sum(E), sum(K), count(D) where D is not null group by B, H, G order by B desc, H, G label sum(E) 'Spent (inc GST)', sum(K) 'Claimable $', count(D) 'Items'",1),"No receipts yet")`],
  ];
  const ask = [
    ["Items the cheat sheets don't settle. Your accountant decides these."],
    [],
    [`=IFERROR(QUERY(Transactions!A1:T,"select A, C, D, E, G, J, M, N, O where L = 'Yes' order by A desc",1),"Nothing flagged")`],
  ];
  await gjson(`${SHEETS}/${id}/values:batchUpdate`, jsonBody({ valueInputOption: "USER_ENTERED", data: [
    { range: "Transactions!A1", values: [HEADERS] },
    { range: "Summary!A1", values: summary },
    { range: "'Ask accountant'!A1", values: ask },
    { range: "Categories!A1", values: catRows },
    { range: "Settings!A1", values: SETTINGS_ROWS },
  ] }));

  const bold = (sheetId) => ({ repeatCell: { range: { sheetId, startRowIndex: 0, endRowIndex: 1 }, cell: { userEnteredFormat: { textFormat: { bold: true }, backgroundColor: { red: 0.9, green: 0.94, blue: 0.98 } } }, fields: "userEnteredFormat(textFormat,backgroundColor)" } });
  const money = (startColumnIndex) => ({ repeatCell: { range: { sheetId: firstId, startRowIndex: 1, startColumnIndex, endColumnIndex: startColumnIndex + 1 }, cell: { userEnteredFormat: { numberFormat: { type: "CURRENCY", pattern: "$#,##0.00" } } }, fields: "userEnteredFormat.numberFormat" } });
  await gjson(`${SHEETS}/${id}:batchUpdate`, jsonBody({ requests: [
    bold(firstId), bold(103), bold(104),
    money(4), money(5), money(10),
    { repeatCell: { range: { sheetId: firstId, startRowIndex: 1, startColumnIndex: 0, endColumnIndex: 1 }, cell: { userEnteredFormat: { numberFormat: { type: "DATE", pattern: "dd/mm/yyyy" } } }, fields: "userEnteredFormat.numberFormat" } },
    // Category column: dropdown from the Categories tab, so you can fix a category in the Sheet on any device.
    { setDataValidation: { range: { sheetId: firstId, startRowIndex: 1, startColumnIndex: 6, endColumnIndex: 7 },
      rule: { condition: { type: "ONE_OF_RANGE", values: [{ userEnteredValue: "=Categories!$A$2:$A" }] }, showCustomUi: true, strict: true } } },
    { setDataValidation: { range: { sheetId: firstId, startRowIndex: 1, startColumnIndex: 11, endColumnIndex: 12 },
      rule: { condition: { type: "ONE_OF_LIST", values: [{ userEnteredValue: "Yes" }, { userEnteredValue: "No" }] }, showCustomUi: true, strict: true } } },
    { setDataValidation: { range: { sheetId: firstId, startRowIndex: 1, startColumnIndex: 9, endColumnIndex: 10 },
      rule: { condition: { type: "NUMBER_BETWEEN", values: [{ userEnteredValue: "0" }, { userEnteredValue: "100" }] }, strict: true } } },
    { setDataValidation: { range: { sheetId: 104, startRowIndex: 2, endRowIndex: 3, startColumnIndex: 1, endColumnIndex: 2 },
      rule: { condition: { type: "ONE_OF_LIST", values: [{ userEnteredValue: "Yes" }, { userEnteredValue: "No" }] }, showCustomUi: true, strict: true } } },
    { updateDimensionProperties: { range: { sheetId: firstId, dimension: "COLUMNS", startIndex: 16, endIndex: 20 }, properties: { hiddenByUser: true }, fields: "hiddenByUser" } },
    { autoResizeDimensions: { dimensions: { sheetId: 103, dimension: "COLUMNS", startIndex: 0, endIndex: 3 } } },
    { updateDimensionProperties: { range: { sheetId: 104, dimension: "COLUMNS", startIndex: 0, endIndex: 3 }, properties: { pixelSize: 260 }, fields: "pixelSize" } },
  ] }));
  return { id };
}

// ---------- Settings (shared by all devices, stored in the Sheet) ----------

export async function loadSettings() {
  const r = await gjson(`${SHEETS}/${ids().sheetId}/values/${encodeURIComponent("Settings!B1:B10")}`);
  const v = (row) => (r.values?.[row - 1]?.[0] ?? "").toString();
  return {
    job: v(SETTINGS_KEYS.job), gst: v(SETTINGS_KEYS.gst) === "Yes", business: v(SETTINGS_KEYS.business),
    reimbursed: v(SETTINGS_KEYS.reimbursed), people: v(SETTINGS_KEYS.people),
  };
}

export async function saveSettings(s) {
  await gjson(`${SHEETS}/${ids().sheetId}/values/${encodeURIComponent("Settings!B2:B6")}?valueInputOption=RAW`, jsonBody({
    values: [[s.job], [s.gst ? "Yes" : "No"], [s.business], [s.reimbursed], [s.people]],
  }, "PUT"));
}

// ---------- Reading and writing receipts ----------

export async function listRecent(limit = 40) {
  const r = await gjson(`${SHEETS}/${ids().sheetId}/values/${encodeURIComponent("Transactions!A2:T")}?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`);
  const rows = (r.values || []).map((row) => Object.fromEntries(HEADERS.map((h, i) => [h, row[i] ?? ""])));
  return rows.reverse().slice(0, limit);
}

// True if rows with this Receipt ID are already in the Sheet. Used when retrying an upload
// whose connection dropped, so the same receipt is never added twice.
export async function hasReceipt(receiptId) {
  const r = await gjson(`${SHEETS}/${ids().sheetId}/values/${encodeURIComponent("Transactions!Q2:Q")}`);
  return (r.values || []).some((row) => row[0] === receiptId);
}

export async function totals() {
  const r = await gjson(`${SHEETS}/${ids().sheetId}/values/${encodeURIComponent("Transactions!A2:L")}?valueRenderOption=UNFORMATTED_VALUE`);
  return r.values || [];
}

// Builds one Sheet row per item. Formulas keep Bucket, Tax return label and Claimable $ correct
// even if you later change the Category or Claim % directly in the Sheet.
export function buildRow(line) {
  const ROW = "ROW()";
  const bucket = `=IFERROR(VLOOKUP(INDEX(G:G,${ROW}),Categories!A:C,2,FALSE),"")`;
  const ret = `=IFERROR(VLOOKUP(INDEX(G:G,${ROW}),Categories!A:C,3,FALSE),"")`;
  const claim = `=IFERROR(IF(AND(INDEX(H:H,${ROW})="${BUCKETS.ABN}",Settings!$B$3="Yes"),INDEX(E:E,${ROW})-INDEX(F:F,${ROW}),INDEX(E:E,${ROW}))*INDEX(J:J,${ROW})/100,0)`;
  const link = line.fileUrl ? `=HYPERLINK("${line.fileUrl}","Open receipt")` : "No photo";
  // A leading apostrophe makes Sheets keep text as text (so "3/4 bolts" is not turned into a date,
  // and text starting with = is never run as a formula). The apostrophe itself is not shown.
  const safe = (s) => "'" + String(s ?? "");
  return [
    line.date, line.fy, safe(line.supplier), safe(line.item), line.amount, line.gst,
    line.categoryLabel, bucket, ret, line.pct, claim,
    line.ask ? "Yes" : "No", safe(line.notes), link, safe(line.person), safe(line.abn),
    line.receiptId, line.lineId, line.fileId || "", line.added,
  ];
}

export async function uploadFile(blob, name, parentId) {
  const meta = { name, parents: [parentId], appProperties: { taxapp: "receipt" } };
  const form = new FormData();
  form.append("metadata", new Blob([JSON.stringify(meta)], { type: "application/json" }));
  form.append("file", blob);
  return gjson(`${UPLOAD}/files?uploadType=multipart&fields=id,webViewLink`, { method: "POST", body: form });
}

export async function receiptsFolderFor(fy) {
  const f = await findOrCreateFolder("FY" + fy, ids().receiptsId, "fy", fy);
  return f.id;
}

export async function appendLines(lines) {
  const rows = lines.map(buildRow);
  await gjson(`${SHEETS}/${ids().sheetId}/values/${encodeURIComponent("Transactions!A1")}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`, jsonBody({ values: rows }));
}

// Saves an Excel copy of the live Sheet into the Drive folder and returns it for download.
export async function exportXlsx() {
  const mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  const res = await gfetch(`${DRIVE}/files/${ids().sheetId}/export?mimeType=${encodeURIComponent(mime)}`);
  const blob = new Blob([await res.blob()], { type: mime });
  const name = `${CONFIG.SHEET_NAME} (Excel copy ${new Date().toISOString().slice(0, 10)}).xlsx`;
  const existing = await findByAppProp("xlsx", null, mime, ids().rootId);
  if (existing) {
    await gfetch(`${UPLOAD}/files/${existing.id}?uploadType=media`, { method: "PATCH", headers: { "Content-Type": mime }, body: blob });
    await gjson(`${DRIVE}/files/${existing.id}`, jsonBody({ name }, "PATCH"));
  } else {
    const meta = { name, parents: [ids().rootId], appProperties: { taxapp: "xlsx" } };
    const form = new FormData();
    form.append("metadata", new Blob([JSON.stringify(meta)], { type: "application/json" }));
    form.append("file", blob);
    await gjson(`${UPLOAD}/files?uploadType=multipart&fields=id`, { method: "POST", body: form });
  }
  return { blob, name };
}

// True once this device has opened the records at least once (needed to work offline).
export function isSetUp() { return !!ids()?.sheetId; }

export function links() {
  const i = ids() || {};
  return { sheetUrl: i.sheetUrl, folderUrl: i.folderUrl, email: i.email };
}
