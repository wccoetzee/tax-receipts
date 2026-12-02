// Spending categories, built from the two ATO cheat sheets in this project.
// Each category belongs to one bucket. "One expense = one bucket" (Cheat Sheet 1, section 1).
// pct = the default claim % the app suggests. The person can always change it.

export const BUCKETS = {
  JOB: "Job (employee)",
  ABN: "ABN business",
  OTHER: "Other deduction",
  PRIVATE: "Not claimable",
  ASK: "Ask accountant",
};

export const CATEGORIES = [
  // Bucket A: the job (salary). Return items D1 to D5.
  { id: "job_car", bucket: "JOB", label: "Job: car trips for work", ret: "D1 Work-related car expenses", pct: 100,
    help: "Fuel, tolls, parking for trips FOR work (between workplaces, to a site). Not home to work. Cents per km needs a km record." },
  { id: "job_travel", bucket: "JOB", label: "Job: overnight work travel", ret: "D2 Work-related travel expenses", pct: 100,
    help: "Accommodation, meals, incidentals when the employer requires you to sleep away from home. Not if reimbursed." },
  { id: "job_clothing", bucket: "JOB", label: "Job: uniform, PPE, laundry", ret: "D3 Work-related clothing, laundry and dry-cleaning", pct: 100,
    help: "Compulsory or registered uniform, occupation-specific clothing, PPE (steel caps, hi-vis). Not conventional clothing." },
  { id: "job_education", bucket: "JOB", label: "Job: self-education", ret: "D4 Work-related self-education expenses", pct: 100,
    help: "Courses, books directly linked to your CURRENT job. Not study for a new career." },
  { id: "job_tools", bucket: "JOB", label: "Job: tools & equipment under $300", ret: "D5 Other work-related expenses", pct: 100,
    help: "Tools or equipment used for work, $300 or less each. Claim the work-use % only." },
  { id: "job_asset", bucket: "JOB", label: "Job: equipment over $300 (depreciate)", ret: "D5 Other work-related expenses (depreciation)", pct: 100,
    help: "Laptop, desk, chair etc. over $300. Depreciated over its effective life, work-use % only." },
  { id: "job_phone", bucket: "JOB", label: "Job: phone & internet (work %)", ret: "D5 Other work-related expenses", pct: 0,
    help: "Work-use % of phone and internet. Do not claim if you use the WFH fixed rate (double claim). Needs a 4-week diary for the %." },
  { id: "job_wfh", bucket: "JOB", label: "Job: working from home costs", ret: "D5 Other work-related expenses", pct: 0,
    help: "Electricity, stationery etc. Usually covered by the 70c/hr fixed rate (needs an hours record), so the bill itself is often not claimed." },
  { id: "job_memberships", bucket: "JOB", label: "Job: union fees, memberships, subscriptions", ret: "D5 Other work-related expenses", pct: 100,
    help: "Union fees, professional association fees, work-related subscriptions." },

  // Bucket B: the ABN side business. Business & professional items schedule.
  { id: "abn_stock", bucket: "ABN", label: "ABN: stock, materials, supplies", ret: "Business schedule: purchases and other costs", pct: 100,
    help: "Things you resell or use up to make what you sell." },
  { id: "abn_asset", bucket: "ABN", label: "ABN: tools, equipment, computers", ret: "Business schedule: depreciation (instant asset write-off under $20,000)", pct: 100,
    help: "Business assets. Under $20,000 each can be written off immediately. Business-use % only." },
  { id: "abn_vehicle", bucket: "ABN", label: "ABN: vehicle (business trips)", ret: "Business schedule: motor vehicle expenses", pct: 0,
    help: "Fuel and car costs for business trips only. Needs a logbook or km record. Driving to your day job is not business travel." },
  { id: "abn_home_office", bucket: "ABN", label: "ABN: home office running costs", ret: "Business schedule: other expenses", pct: 0,
    help: "Business % of energy, internet etc., or 70c/hr fixed rate. Rent or mortgage interest only for a genuine place of business (get advice)." },
  { id: "abn_software", bucket: "ABN", label: "ABN: software, website, advertising", ret: "Business schedule: other expenses", pct: 100,
    help: "Software, subscriptions, website, domain, hosting, advertising, marketing." },
  { id: "abn_fees", bucket: "ABN", label: "ABN: accounting, bank fees", ret: "Business schedule: other expenses", pct: 100,
    help: "Accountant and tax agent fees for the business, business bank account fees." },
  { id: "abn_insurance", bucket: "ABN", label: "ABN: business insurance", ret: "Business schedule: other expenses", pct: 100,
    help: "Public liability, professional indemnity, business contents insurance." },
  { id: "abn_phone", bucket: "ABN", label: "ABN: phone & internet (business %)", ret: "Business schedule: other expenses", pct: 0,
    help: "Business-use % of phone and internet. Never the same dollars as the job %." },
  { id: "abn_training", bucket: "ABN", label: "ABN: training for the business", ret: "Business schedule: other expenses", pct: 100,
    help: "Training related to your current business activities." },
  { id: "abn_other", bucket: "ABN", label: "ABN: other business expense", ret: "Business schedule: other expenses", pct: 100,
    help: "A genuine business cost that fits none of the other ABN categories." },

  // Other personal deductions (section 7 of Cheat Sheet 1).
  { id: "other_donation", bucket: "OTHER", label: "Donation to a charity (DGR, $2+)", ret: "D9 Gifts or donations", pct: 100,
    help: "$2 or more to a registered DGR, with nothing received in return. Not raffle tickets." },
  { id: "other_tax_affairs", bucket: "OTHER", label: "Cost of managing tax affairs", ret: "D10 Cost of managing tax affairs", pct: 100,
    help: "Tax agent fees and tax software for your personal return." },
  { id: "other_income_protection", bucket: "OTHER", label: "Income protection insurance", ret: "D15 Other deductions (income protection)", pct: 100,
    help: "Income protection premiums paid outside super." },
  { id: "other_investment", bucket: "OTHER", label: "Investment expenses", ret: "D7 / D8 Interest, dividend and investment deductions", pct: 100,
    help: "Costs of earning interest, dividends or rental income." },

  // Not claimable (Cheat Sheet 1, section 3 and 4 "cannot claim" lists).
  { id: "private", bucket: "PRIVATE", label: "Private / personal (not claimable)", ret: "Not claimable", pct: 0,
    help: "Groceries, personal items, everyday meals, coffee, conventional clothing, grooming, gym, home-to-work travel." },
  { id: "reimbursed", bucket: "PRIVATE", label: "Reimbursed by employer (not claimable)", ret: "Not claimable", pct: 0,
    help: "Anything your employer paid back or paid for you." },
  { id: "entertainment", bucket: "PRIVATE", label: "Entertainment (not deductible)", ret: "Not claimable", pct: 0,
    help: "Business lunches, client drinks, events. Generally not deductible." },
  { id: "fines", bucket: "PRIVATE", label: "Fines & penalties (not claimable)", ret: "Not claimable", pct: 0,
    help: "Speeding, parking and other fines." },

  // The rules do not settle it: the accountant decides.
  { id: "ask_accountant", bucket: "ASK", label: "Ask accountant", ret: "Accountant to decide", pct: 0,
    help: "The cheat sheets don't settle this one. It is flagged for your accountant." },
];

export const CATEGORY_BY_ID = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));
export const CATEGORY_BY_LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.label, c]));

export function bucketOf(catId) {
  const c = CATEGORY_BY_ID[catId];
  return c ? BUCKETS[c.bucket] : "";
}

// Australian financial year: 1 July to 30 June. "2026-27" for 15 Dec 2026.
export function financialYear(isoDate) {
  const d = new Date(isoDate + "T00:00:00");
  if (isNaN(d)) return "";
  const y = d.getFullYear();
  const start = d.getMonth() >= 6 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}
