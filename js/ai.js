// Reads a receipt photo with Claude and suggests a category for each line item,
// using ONLY the two cheat sheets as the rule book.

import { Anthropic } from "../vendor/anthropic-sdk.mjs";
import { CHEAT_SHEET_1, CHEAT_SHEET_2 } from "./rules.js";
import { CATEGORIES } from "./categories.js";

export const MODELS = [
  { id: "claude-opus-5-5", label: "Claude Opus 5.5 (most accurate, about 7 to 10 US cents a receipt)" },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5 (good, about 4 US cents a receipt)" },
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5 (cheapest, under 1 US cent a receipt, less careful)" },
];

const CATEGORY_LIST = CATEGORIES.map((c) => `- ${c.id}: ${c.label}. Return label: ${c.ret}. ${c.help}`).join("\n");

const RULES_PROMPT = `You help an Australian taxpayer sort receipts so their registered tax agent can prepare their return.
The taxpayer is a full-time PAYG employee who also runs a sole-trader ABN side business.

Your ONLY rule book is the two cheat sheets below. Do not use other tax rules. Key rules from them:
- One expense = one bucket. Job (employee) and ABN business expenses are never mixed, and the same dollar is never claimed twice.
- Private or domestic items are never claimable. Partly private items are claimed only for the work or business share (apportion).
- Anything reimbursed by the employer is not claimable.
- When the cheat sheets do not settle an item, or the answer depends on a fact only the taxpayer knows, do NOT guess.
  Either ask the taxpayer a short question with answer options, or use the category ask_accountant.

Category ids you may use (use the id exactly):
${CATEGORY_LIST}

How to read the receipt:
- Extract supplier name, supplier ABN if printed, date (YYYY-MM-DD; Australian receipts are day/month/year), total, and total GST.
- List each purchased item with its line total INCLUDING GST and its GST share (if GST per line is not shown, use amount/11 for items marked taxable, 0 for GST-free items such as basic food, and 0 if you cannot tell).
- Many obviously private items (for example a grocery shop) may be grouped into one line such as "Groceries and household (14 items)".
- Discounts, surcharges, delivery and rounding are their own lines, so the item amounts add up to the receipt total.
- If the image is not a receipt or is unreadable, set is_legible to false and explain in notes.

How to categorise each item:
- suggested_category: your best category id. suggested_claim_percent: 0 to 100 (0 for not claimable).
- confidence: high only when the item and the rule are both clear.
- reason: one short sentence that names the cheat-sheet rule you applied.
- question: when the right category depends on how the taxpayer uses the item (job, business, private, or a mix), whether it was reimbursed, or the work-use %, write ONE short plain-English question. Otherwise an empty string.
- answer_options: 2 to 4 options for that question, each with the category id and claim % it leads to. Include a private / not claimable option where that is a real possibility. Leave the list empty when there is no question.
- Never use ask_accountant just to avoid asking a simple question. Use it when even the taxpayer's answer would not settle it under the cheat sheets (for example home occupancy costs, PSI questions, or assets near the $20,000 write-off limit).

=== CHEAT SHEET 1 ===
${CHEAT_SHEET_1}

=== CHEAT SHEET 2 ===
${CHEAT_SHEET_2}`;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["is_legible", "supplier", "supplier_abn", "date", "total", "gst_total", "payment_method", "notes", "items"],
  properties: {
    is_legible: { type: "boolean" },
    supplier: { type: "string" },
    supplier_abn: { type: "string" },
    date: { type: "string" },
    total: { type: "number" },
    gst_total: { type: "number" },
    payment_method: { type: "string" },
    notes: { type: "string" },
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["description", "amount", "gst", "suggested_category", "suggested_claim_percent", "confidence", "reason", "question", "answer_options"],
        properties: {
          description: { type: "string" },
          amount: { type: "number" },
          gst: { type: "number" },
          suggested_category: { type: "string", enum: CATEGORIES.map((c) => c.id) },
          suggested_claim_percent: { type: "number" },
          confidence: { type: "string", enum: ["high", "medium", "low"] },
          reason: { type: "string" },
          question: { type: "string" },
          answer_options: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["label", "category", "claim_percent"],
              properties: {
                label: { type: "string" },
                category: { type: "string", enum: CATEGORIES.map((c) => c.id) },
                claim_percent: { type: "number" },
              },
            },
          },
        },
      },
    },
  },
};

export class AiError extends Error {}

// images: array of base64 JPEG strings (no data: prefix). profile: settings from the Sheet.
export async function readReceipt({ apiKey, model, images, profile }) {
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 2, timeout: 180000 });
  const about = [
    `Today's date: ${new Date().toISOString().slice(0, 10)}.`,
    `The taxpayer's job: ${profile.job || "not stated"}.`,
    `The taxpayer's ABN business: ${profile.business || "not stated"}.`,
    `Registered for GST: ${profile.gst ? "yes" : "no"}.`,
    profile.reimbursed ? `The employer reimburses: ${profile.reimbursed}.` : "",
    profile.hint ? `Note from the taxpayer about this receipt: ${profile.hint}` : "",
  ].filter(Boolean).join("\n");

  const params = {
    model,
    max_tokens: 16000,
    system: [
      { type: "text", text: RULES_PROMPT, cache_control: { type: "ephemeral" } }, // cached: cheaper from the 2nd receipt
      { type: "text", text: about },
    ],
    messages: [{
      role: "user",
      content: [
        ...images.map((data) => ({ type: "image", source: { type: "base64", media_type: "image/jpeg", data } })),
        { type: "text", text: images.length > 1 ? `These ${images.length} photos are pages of ONE receipt. Read and categorise it.` : "Read and categorise this receipt." },
      ],
    }],
    output_config: { format: { type: "json_schema", schema: SCHEMA } },
  };
  if (model !== "claude-haiku-5-5") {
    // If a safety check declines the request, the API retries on a suitable model instead of failing.
    params.betas = ["server-side-fallback-2026-07-01"];
    params.fallbacks = "default";
  }

  let res;
  try {
    res = await client.beta.messages.create(params);
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new AiError("The Claude API key was rejected. Check it in Settings.");
    if (e instanceof Anthropic.PermissionDeniedError) throw new AiError("The Claude API key has no access. Check your Anthropic Console account and billing.");
    if (e instanceof Anthropic.RateLimitError) throw new AiError("Too many requests or your spend limit was reached. Wait a minute, or check your limit in the Anthropic Console.");
    if (e instanceof Anthropic.APIConnectionError) throw new AiError("Could not reach the Claude API. Check your internet connection.");
    if (e instanceof Anthropic.APIError) throw new AiError("Claude API error: " + e.message);
    throw e;
  }
  if (res.stop_reason === "refusal") throw new AiError("The AI declined to read this image. Enter it by hand instead.");
  if (res.stop_reason === "max_tokens") throw new AiError("The receipt was too long to read in one go. Try fewer pages per receipt.");
  const text = res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  try {
    return { data: JSON.parse(text), usage: res.usage };
  } catch {
    throw new AiError("The AI answer could not be read. Try again, or enter the receipt by hand.");
  }
}
