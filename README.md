# RD Payment Tracker

Live app: https://bharateshgindi.github.io/rd-tracker/

- **Admin** logs in with email + password: adds customers, RD 1 / RD 2 per customer, records payments, sends WhatsApp reminders, creates customer logins.
- **Customers** log in with their mobile number + the password the admin gave them, and can only view their own RDs.

Backend: Supabase project `rd-tracker` (Mumbai, free plan) with an edge function `customer-login`.

---

# RD Payment Tracker – Setup Guide (100% free)

You need two free accounts: **Supabase** (login + database) and **Cloudflare** (hosting the page).
Total time: about 15 minutes.

---

## Step 1 – Create the database (Supabase)

1. Go to https://supabase.com → **Start your project** → sign up (GitHub or email).
2. Click **New project**.
   - Name: `rd-tracker`
   - Database password: choose a strong one and save it somewhere safe.
   - Region: **South Asia (Mumbai)**.
   - Plan: **Free**.
3. Wait 1–2 minutes for the project to be ready.
4. Left menu → **SQL Editor** → **New query**.
5. Open `schema.sql`, copy everything, paste it in, click **Run**. You should see "Success. No rows returned".

## Step 2 – Create your admin login

1. Left menu → **Authentication** → **Users** → **Add user** → **Create new user**.
2. Enter your email and a password. Tick **Auto Confirm User**. Click **Create user**.
3. **Important – block strangers from signing up:**
   Authentication → **Sign In / Providers** (or **Settings**) → turn **OFF** "Allow new users to sign up" → **Save**.

## Step 3 – Connect the app to your database

1. Left menu → **Project Settings** → **API Keys** (and **Data API** for the URL).
2. Copy:
   - **Project URL** – looks like `https://abcd1234.supabase.co`
   - **Publishable key** (starts with `sb_publishable_…`) – or the legacy **anon public** key, either works.
3. Open `index.html` in Notepad, find the SETTINGS section near the top of the script and paste them:

```js
const SUPABASE_URL = "https://abcd1234.supabase.co";
const SUPABASE_KEY = "sb_publishable_xxxxxxxxxxxx";
const DUE_SOON_DAYS = 3;          // days before due date to show reminder
const AGENT_NAME = "Bharatesh";   // optional, added at the end of WhatsApp messages
```

4. Save. You can test it immediately by double-clicking `index.html` to open it in Chrome and logging in.

> The publishable key is meant to be public. Your data is protected by the login and the
> security rules in `schema.sql` – without your email and password nobody can read anything.
> **Never** paste the `secret` / `service_role` key into the page.

## Step 4 – Put it online (Cloudflare Pages)

1. Go to https://dash.cloudflare.com → sign up free.
2. Left menu → **Workers & Pages** → **Create** → **Pages** → **Upload assets** (drag and drop).
3. Project name: e.g. `rd-tracker` → **Create project**.
4. Drag in `index.html` (only this file is needed) → **Deploy site**.
5. Your site is live at `https://rd-tracker.pages.dev` (or similar).

To update later: open the project → **Create new deployment** → upload the new `index.html`.

**On your phone:** open the link in Chrome → ⋮ menu → **Add to Home screen**. It then opens like an app.

---

## Daily use

| Task | How |
|---|---|
| Add a customer | Customers → **+ Add customer** |
| Edit / delete a customer | Tap the name → **Edit** or **Delete** (delete also removes their payments) |
| Record a payment | **Mark paid** → check month, amount and date → Save |
| Fix a wrong entry | Tap the name → find the month → **Undo** |
| Send reminders | Dashboard → **Due soon** / **Overdue** → tap **WhatsApp** → press Send in WhatsApp |
| Backup | Export → download both files once a month |

**Start month** = the month of the customer's first instalment. If you're adding an existing
customer who has already paid some months, add them with their real start month, then use
**Mark paid** for the past months (or tell me and I'll add a "bulk mark paid" button).

---

## Free plan limits (fine for under 100 customers)

- **Supabase pauses a free project after 7 days with no activity.** If you open the app daily
  this never happens. If it does pause, log in to supabase.com and click **Restore project**; your
  data is not lost.
- Cloudflare Pages: unlimited visits on the free plan.
- WhatsApp messages are sent from your own WhatsApp, so there's no cost.
