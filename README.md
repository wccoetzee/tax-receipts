# Tax Receipts

An installable web app (PWA) for Windows, iPhone and Android that scans receipts, sorts each item into
ATO buckets (job, ABN business, other deductions, not claimable, ask accountant) using the two cheat
sheets in `js/rules.js`, saves the receipt as a PDF in Google Drive, and adds one row per item to a
live Google Sheet with a link to the PDF.

- Live app: https://wccoetzee.github.io/tax-receipts/
- Try it with fake data: https://wccoetzee.github.io/tax-receipts/?demo=1
- Setup steps: [SETUP.md](SETUP.md)

No build step: plain HTML, CSS and JavaScript modules. `vendor/` holds the Anthropic TypeScript SDK
(bundled for the browser with esbuild) and jsPDF, so the app loads nothing from third-party CDNs.

General information only, not tax advice.
