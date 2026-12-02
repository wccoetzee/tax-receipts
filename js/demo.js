// Demo mode (open the app with ?demo=1). Uses fake Google and fake AI so you can try
// every screen before any setup. Nothing leaves the device and nothing is saved to Drive.

import { HEADERS, buildRow } from "./google.js";
export { HEADERS, buildRow };
export class AuthError extends Error {}
export class OfflineError extends Error {}
export function isSetUp() { return true; }
export async function hasReceipt(id) { return state().rows.some((r) => r[16] === id); }

const K = "tr.demo";
const state = () => JSON.parse(localStorage.getItem(K) || '{"signedIn":false,"rows":[],"settings":{"job":"Electrician (employee)","gst":false,"business":"Small web design side business","reimbursed":"","people":"Me, Partner"}}');
const put = (s) => localStorage.setItem(K, JSON.stringify(s));

export function signIn() { const s = state(); s.signedIn = true; put(s); location.reload(); }
export function handleRedirect() { return null; }
export function minutesLeft() { return state().signedIn ? 60 : 0; }
export function signOut() { const s = state(); s.signedIn = false; put(s); }
export async function init() { return links(); }
export function links() { return { sheetUrl: "#demo-sheet", folderUrl: "#demo-folder", email: "demo@example.com" }; }
export async function loadSettings() { return state().settings; }
export async function saveSettings(v) { const s = state(); s.settings = v; put(s); }
export async function receiptsFolderFor(fy) { return "demo-fy-" + fy; }
export async function uploadFile(blob, name) { return { id: "demo-file-" + Date.now(), webViewLink: "#demo-file-" + encodeURIComponent(name) }; }
export async function appendLines(lines) {
  const s = state();
  for (const l of lines) {
    const row = buildRow(l).map((v) => (typeof v === "string" && v.startsWith("'") ? v.slice(1) : v));
    row[7] = l.bucket; row[8] = l.ret; row[10] = Math.round(l.amount * l.pct) / 100; row[13] = l.fileUrl;
    s.rows.push(row);
  }
  put(s);
}
export async function listRecent(limit = 40) {
  return state().rows.map((row) => Object.fromEntries(HEADERS.map((h, i) => [h, row[i] ?? ""]))).reverse().slice(0, limit);
}
export async function totals() { return state().rows; }
export async function exportXlsx() { return { blob: new Blob(["demo"], { type: "text/plain" }), name: "demo.txt" }; }

export async function readReceipt() {
  await new Promise((r) => setTimeout(r, 900));
  return { usage: {}, data: {
    is_legible: true, supplier: "Bunnings Warehouse", supplier_abn: "26 008 672 179", date: new Date().toISOString().slice(0, 10),
    total: 186.3, gst_total: 16.94, payment_method: "Visa", notes: "",
    items: [
      { description: "Steel cap work boots", amount: 129.0, gst: 11.73, suggested_category: "job_clothing", suggested_claim_percent: 100, confidence: "high",
        reason: "Protective gear such as steel caps is claimable (Cheat Sheet 1, section 3).", question: "", answer_options: [] },
      { description: "Cordless drill bit set", amount: 39.0, gst: 3.55, suggested_category: "job_tools", suggested_claim_percent: 100, confidence: "medium",
        reason: "Tools under $300 for work are claimable, but it depends on what you use them for.",
        question: "What will you mainly use the drill bit set for?",
        answer_options: [
          { label: "My job", category: "job_tools", claim_percent: 100 },
          { label: "My ABN business", category: "abn_asset", claim_percent: 100 },
          { label: "Home / private", category: "private", claim_percent: 0 },
        ] },
      { description: "Sausage sizzle and drink", amount: 6.5, gst: 0.59, suggested_category: "private", suggested_claim_percent: 0, confidence: "high",
        reason: "Meals on a normal day are private (Cheat Sheet 1, section 3).", question: "", answer_options: [] },
      { description: "Garden potting mix", amount: 11.8, gst: 1.07, suggested_category: "private", suggested_claim_percent: 0, confidence: "high",
        reason: "Household and garden items are private.", question: "", answer_options: [] },
    ],
  } };
}
