# Tax Receipts: setup guide

Snap a receipt on any of your devices. The app reads it, asks you about anything it can't decide,
sorts each item into the buckets from your two ATO cheat sheets, saves a PDF of the receipt to your
Google Drive, and adds a row per item to one live Google Sheet with a link to the PDF.

> General information only, not tax advice. Your registered tax agent makes the final call.

---

## Part 0: What you are getting, honestly

**How it works**

| Piece | Where it lives | Cost |
|---|---|---|
| The app (web code) | GitHub Pages, `https://wccoetzee.github.io/tax-receipts/` | Free |
| Your records: 1 Google Sheet + receipt PDFs | Your own Google Drive, folder **Tax Receipts** | Free (uses your Drive space) |
| Reading receipts with AI | Anthropic's Claude API, pay as you go | About 7 to 10 US cents per receipt on the best model. 300 receipts a year is about US$20 to $30. Cheaper models are in Settings. |

**Honest trade-offs**

1. **It is a Google Sheet, not an .xlsx file.** An Excel file in Drive cannot be safely edited live by
   four devices at once (you get conflicting copies). A Google Sheet can. Tap **Excel copy (.xlsx)**
   at any time for a real Excel file for your accountant; a copy is also saved in the Drive folder.
2. **It is a web app you install, not an App Store app.** This is the only approach that runs the
   same code on Windows, iPhone and Android for free. It installs with its own icon and opens in its
   own window. **It works offline:** take photos and save receipts with no signal, and they upload by
   themselves when you're back online (see Part 5). The AI reading itself needs internet.
3. **Google sign-in lasts one hour.** After that the app asks you to tap "Sign in with Google" again
   (one tap, no password if you are signed in to Google). Anything you were working on is kept.
   This is the price of not running a server that holds your passwords.
4. **The AI can misread a receipt.** Always glance over the items before you tap Save. The app checks
   that the items add up to the receipt total and warns you if they don't.
5. **The rules are only as good as the cheat sheets.** Anything they don't settle goes to the
   **Ask accountant** tab instead of being guessed.

**Privacy**

- The app can see **only the files it created** in your Drive (Google's `drive.file` permission). It
  cannot see your other Drive files.
- Receipt photos are sent to Anthropic to be read. Anthropic does not train its models on API data by
  default. If you'd rather not send a receipt, use **Add without a photo** and type it in.
- Your Claude API key is stored only on each device. Lock your devices, and set a spend limit (Part 3).
- GitHub holds only the app's code. Your receipts and records never go there.

---

## Part 1: Put the app online (GitHub Pages)

*Skip this part if Claude already created the repo for you; go to step 5 to check it.*

1. Go to https://github.com/new and sign in as **wccoetzee**.
2. Repository name: `tax-receipts`. Choose **Public** (free GitHub Pages needs a public repo). Click **Create repository**.
3. Click **uploading an existing file**. Unzip `tax-receipts-app.zip` on your laptop, open the
   unzipped folder, select **everything inside it** (not the folder itself) and drag it onto the page.
   Click **Commit changes**.
4. In the repo, click **Settings** > **Pages**. Under **Build and deployment**, Source: **Deploy from a branch**,
   Branch: **main**, folder **/ (root)**. Click **Save**.
5. Wait 1 to 2 minutes, then open https://wccoetzee.github.io/tax-receipts/?demo=1 . You should see
   the app with a yellow **DEMO** badge. Try it: everything works with fake data.

---

## Part 2: Let the app use your Google Drive (Google Cloud, about 15 minutes, one time)

Use the Google account whose Drive should hold the records.

1. Go to https://console.cloud.google.com and sign in. Accept the terms if asked.
2. Top left, click the project picker > **New project**. Name: `Tax Receipts`. Click **Create**,
   then make sure the new project is selected in the picker.
3. Open https://console.cloud.google.com/apis/library . Search **Google Drive API**, open it, click **Enable**.
   Go back, search **Google Sheets API**, open it, click **Enable**.
4. Open https://console.cloud.google.com/auth/overview and click **Get started**.
   - App name: `Tax Receipts`. User support email: your email. **Next**.
   - Audience: **External**. **Next**.
   - Contact email: your email. **Next**. Tick the agreement. **Create**.
5. In the left menu click **Audience**. Leave Publishing status as **Testing**.
   Under **Test users** click **Add users**, add your Gmail address (and Sonja's, if she will use it). **Save**.
6. In the left menu click **Data Access** > **Add or remove scopes**. Tick the scope ending in
   `/auth/drive.file` ("See, edit, create and delete only the specific Google Drive files you use with this app").
   Click **Update**, then **Save**.
7. In the left menu click **Clients** > **Create client**.
   - Application type: **Web application**. Name: `Tax Receipts web`.
   - **Authorized JavaScript origins** > Add URI: `https://wccoetzee.github.io`
   - **Authorized redirect URIs** > Add URI: `https://wccoetzee.github.io/tax-receipts/`
     (exactly this, with the slash at the end)
   - Click **Create**. Copy the **Client ID** (it ends in `.apps.googleusercontent.com`).
8. Put the Client ID into the app. Either send it to Claude in the project thread (it is not a secret),
   or do it yourself:
   - On GitHub open `js/config.js` in your repo, click the pencil icon (Edit).
   - Replace `PASTE_YOUR_CLIENT_ID_HERE.apps.googleusercontent.com` with your Client ID, keeping the quotes.
   - Click **Commit changes**. Wait 1 to 2 minutes for GitHub Pages to update.

**What you will see the first time you sign in:** Google may show "Google hasn't verified this app".
That is expected: it is your own private app. Click **Continue**. Then allow access to "the specific
Google Drive files you use with this app".

---

## Part 3: Let the app read receipts (Claude API key, about 10 minutes, one time)

This is separate from any Claude.ai subscription. It is pay as you go.

1. Go to https://console.anthropic.com and sign up or sign in.
2. Click **Settings** > **Billing**. Add a card and buy credit (US$5 is plenty to start; that is
   roughly 50 to 70 receipts on the best model).
3. Click **Settings** > **Limits**. Set a **monthly spend limit**, for example US$10. This caps the cost
   even if the key ever leaks.
4. Click **API keys** > **Create key**. Name it `Tax Receipts`. Copy the key (starts with `sk-ant-`).
   You only see it once. Keep it in your password manager.
5. You will paste it into each device in Part 4.

No key? The app still works: use **Add without a photo** or fill in the items yourself after taking the photo.

---

## Part 4: Install on each device

Open this address on each device: **https://wccoetzee.github.io/tax-receipts/**

**Windows laptops (do both)**
1. Open the address in **Microsoft Edge** or **Google Chrome**.
2. Edge: click the **App available / Install** icon at the right end of the address bar (or **⋯** > **Apps** > **Install this site as an app**).
   Chrome: click the install icon in the address bar (or **⋮** > **Cast, save and share** > **Install page as app**).
3. Click **Install**. Tick **Pin to taskbar** / **Create desktop shortcut** if offered.

**iPhone**
1. Open the address in **Safari** (must be Safari).
2. Tap the **Share** button (square with an arrow) > **Add to Home Screen** > **Add**.
3. Open **Tax Receipts** from the home screen. When you first scan, allow camera access.

**Samsung tablet**
1. Open the address in **Chrome** (or Samsung Internet).
2. Chrome: tap **⋮** > **Add to home screen** > **Install**. Samsung Internet: tap **☰** > **Add page to** > **Home screen**.

**Then on every device**
1. Open the app and tap **Sign in with Google**.
2. The first device creates the **Tax Receipts** folder and the **Tax Records** Sheet in your Drive.
   Do the first sign-in on one device and wait for the home screen before setting up the others, so only one Sheet is made.
3. Tap **⚙ Settings**:
   - **About you** (only once, it is shared by all devices): describe your job and your ABN business in a sentence each,
     list anything your employer reimburses, tick GST if your ABN is registered for GST, and list the people (for example `Waldo, Sonja`). Tap **Save**.
   - **AI receipt reading** (on each device): paste your Claude API key, pick the model, pick who usually uses this device. Tap **Save on this device**.

---

## Part 5: Everyday use

1. Tap **📷 Scan a receipt** and take the photo flat, in good light, filling the screen.
   Long receipt? Tap **Add another page** for each part. Use ⟳ to rotate a photo.
2. Optional: type a hint, such as "for a client job".
3. Tap **Read receipt**. Wait 10 to 40 seconds.
4. Check each item. Coloured edge = bucket: blue Job, green ABN, purple Other deduction, grey Not claimable, orange Ask accountant.
   - Answer any **❓ question** by tapping an option. Not sure? Tap **Not sure: ask my accountant**.
   - Used partly for job and partly for business or private? Tap **Split** and set each part's amount.
   - Fix the category or claim % if needed.
5. Tap **Save to Google Sheet**. The PDF goes to `Tax Receipts/Receipts/FY2026-27/` and each item becomes a row.

**No internet (on site, in a lift, flight mode)?** The app still opens and shows a grey **OFFLINE** badge.
- Take the photo, then tap **Save for later**. When you're back online, tap **Read now** on the home screen
  and carry on from step 3. Or tap **Fill in by hand** and **Save** straight away.
- Everything saved offline is listed under **Saved on this device** on the home screen, and uploads by itself
  when the internet comes back (or tap **Upload now**). If Google sign-in has run out, tap **Sign in to upload**.
- Each device uploads its own receipts. They all add rows to the same Sheet, so nothing needs merging by hand,
  and a receipt is never added twice even if the connection drops halfway.
- Saved receipts live only on that device until they upload, so don't sign out or clear the browser data
  while the list isn't empty. The app must have been opened online once on that device first.

Changed your mind later? Edit the **Category** (it's a dropdown) or **Claim %** straight in the Google Sheet on any
device. The Bucket, Tax return label and Claimable $ columns update by themselves.

---

## Part 6: At tax time

1. Open the Sheet. The **Summary** tab totals every financial year, bucket and category.
   The **Ask accountant** tab lists everything you need to discuss.
2. Tap **Excel copy (.xlsx)** in the app (it also saves the copy into your Drive folder).
3. Send your accountant the Excel copy, or share the **Tax Receipts** Drive folder with them (view only) so the receipt links open for them.
4. For 2026-27, ask your accountant whether the **$1,000 standard deduction** beats your itemised job total.

**Each July:** the tax rules change. Ask Claude in the project to refresh the cheat sheets and update `js/rules.js`.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| "Error 400: redirect_uri_mismatch" | In Google Cloud > Clients, the redirect URI must be exactly `https://wccoetzee.github.io/tax-receipts/` (with the final slash). |
| "Access blocked: app has not completed verification" | Add your Gmail address under Audience > Test users (Part 2, step 5). |
| "Setup is not finished: the Google Client ID is missing" | Do Part 2, step 8. |
| "The Claude API key was rejected" | Paste the key again in Settings. Check it is active in the Anthropic Console. |
| "Spend limit was reached" | Raise the limit or buy credit in the Anthropic Console, or pick a cheaper model in Settings. |
| The app looks old after an update | Close the app fully and open it again while online. |
| I want the records inside my own Drive folder | In Google Drive, drag the **Tax Receipts** folder into your folder. The app finds its files by a hidden tag, not by location, so it keeps working. Don't rename or re-create it. |
| Two "Tax Records" sheets appeared | Two devices signed in for the very first time at the same moment. Keep the one with data, move the other to the Drive bin, then sign out and in on each device. |
