# Sprint Zero — Scope

## Reference

- **Company URL:** https://quickbooks.intuit.com/solopreneur/
- **Repo URL:** an earlier private prototype (private repo, not linked)
- **Local clone (read-only):** read from a local clone (the GitHub repo is private; read this copy instead, and never write, run or install anything in it)

## Build configuration

- **Project type:** web-app
- **Stack profile:** nextjs
- **Data layer:** supabase

One Next.js app serves both the UI and the API, with data in hosted Supabase Postgres and sign-in through Supabase Auth (needs a Supabase project and a `.env`).

## Build level

**MVP**

Real sign-in and real data in Supabase, with the core loop working end-to-end from statement upload to an exported file for the accountant.

## Core loop

The user signs in, uploads a credit card statement PDF, and Claude (`claude-sonnet-5-5`) reads every transaction into a Review queue where the user fixes vendors and categories, adds a business purpose, excludes personal and transfer rows, and posts the rest to the ledger. The ledger shows month tabs, a Year tab and a category-by-month summary, keeps an append-only audit log of every edit to a posted row, and exports to .xlsx and a year-to-date CSV for the accountant.

R29–R31 (the extraction checks) are part of the core loop, not "other endpoints", and get full error handling at MVP.

## Excludes

- An "Open in Google Sheets" button and any Google Sheets sync
- Receipt photos
- Email-in or text-in capture
- Mileage
- Budgets and alerts
- Vercel deploy (the app is built deploy-ready, so a later deploy needs configuration, not a rewrite: see "Runs locally, built deploy-ready" in docs/decisions.md)
- Year lock after filing
- Splitting a charge into business and personal parts
- Income and invoicing
- Bank feeds (Plaid)
- Multiple users
- Reconciliation
- Any reports beyond the ledger grid, the .xlsx and the CSV
- Editable or custom categories (fixed list in R35; editable is the first revision)

## Assumptions made during scoping

- [ASSUMED] With `nextjs`, UI and API live in one app on one port; there is no separate `server/` and `client/` split. Directories, ports and commands resolve from `.claude/stacks.md`.
- [ASSUMED] The `supabase` data layer means the user must create a Supabase project and fill a `.env` before the app runs; it does not clone-and-go.
- [ASSUMED] Google sign-in needs a Google OAuth client configured in the Supabase project. Email/password is the path QA uses, because Google blocks automated login.
- [ASSUMED] Statement reading calls the Anthropic API, so the `.env` also needs an Anthropic API key.
- [ASSUMED] The scope template has no slot for the reply's detailed product rules, so the full reply is kept verbatim below. Downstream spec writers treat it as part of this scope. The numbered requirements (R1–R37) are in the Requirements section below; where they add detail the reply lacks (such as R29), the requirements govern.
- [ASSUMED] The "Reconciliation" exclude means account reconciliation against bank or card balances over time. It does not cover R29's check of one statement's extraction against that statement's own summary, which is in scope.

## Build stages

The build runs in three stages, one after another and never in parallel (ledger L4). Each stage is one engineer spawn. The next stage starts only after the main session has accepted the one before it.

1. **Backend stage 1.** The scaffold (`package.json`, `next.config`, the root layout), the migration, the extraction module in `lib/extraction/` and everything in `evals/`. Its evidence is the eval scorecard.
2. **Backend stage 2.** The API routes, `npm run seed` and `npm run reset-demo`. Its evidence is the list of routes built, each checked against `docs/api-contract.md`.
3. **Frontend.** The pages and components. Its evidence is the list of screens built, each checked against `docs/user-stories.md`.

The backend engineer owns `package.json`, `next.config`, the root layout, root `lib/`, `app/api/`, `evals/`, `migrations/` and `scripts/`. The frontend engineer owns the product pages and components, and keeps the browser Supabase client and the API client in `app/lib/client.js` (note N4). The frontend adds a dependency only with `npm install <name>`, never by rewriting `package.json`.

A reply in the wrong format for finished work is a reporting defect: the same engineer restates it, and no attempt is used. If an engineer ends a stage in `BUILD_NEEDED`, that stage is re-spawned once at medium effort. If it fails again, the next attempt at that stage runs in a new session at high effort (L36).

## Build environment

- **Project root (L2).** The Next.js project root is the repo root. Every path in `docs/api-contract.md` (`app/api/`, `lib/`, `evals/`, `scripts/`, `tests/`) and every `npm run` command is relative to it. The backend engineer scaffolds by hand: it writes `package.json`, `next.config` and `app/layout.js`, then installs. It does not run a scaffolding tool that chooses a folder. Tailwind and the linter leave out `examples/` and `presenter/`.
- **Environment variables (L5).** The app uses eight names: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `DATABASE_URL`, `ANTHROPIC_API_KEY`, `NEXT_PUBLIC_SITE_URL`, `APP_TIME_ZONE` (default `America/New_York`, L19) and `DEMO_USER_PASSWORD`. `.env.example` lists all eight. The operator has filled `.env` himself.
- **Nobody reads `.env` (L35, note N1).** No agent opens, prints, searches or copies `.env`. Next.js loads it when the app runs. Every standalone script (`migrate`, `seed`, `reset-demo`, `evals/run.js`, `check-env`) is started as `node --env-file=.env <script>`, which is what its `npm run` entry does. `npm run check-env` (`scripts/check-env.js`) prints only the names that are missing, never a value. It also prints "match" or "mismatch" for whether `NEXT_PUBLIC_SUPABASE_URL` and `DATABASE_URL` name the same Supabase project (P3).
- **Supabase project (L6, L7, L28).** The project is new and empty, on the Pro plan, with Confirm email off and an ES256 signing key. Development, QA and the demo share it. Leftover `qa-test-*` users are accepted. Real books go into a new project at deploy time.
- **Keys and row-level security (L8).** The secret key is used on the server only, by route handlers and scripts. Row-level security is on for every table with no policies, so the browser's publishable key can't read or write any table directly.
- **Permissions (L35).** The executor runs in auto mode with the `.env` deny rules kept. Package installs, Anthropic API calls through the app and its scripts, and writes to the hosted database are allowed.
- **Nothing is committed (L3, note N3, P4).** No app code is committed to this repo, and no automatic commit runs during the build. `.gitignore` covers `.next/`, `/app/`, `/lib/`, `/evals/`, `/scripts/`, `/migrations/`, `/tests/`, `/public/`, the root `package.json`, `package-lock.json`, `next.config.*`, `seed.js` and `migrate.js`. The app's final home is a new repo, `lozierk/QuickBucks`, after the operator's manual test.
- **No deadline and no dollar budget (L30).** The one spending limit is the eval's: the build stops and asks the operator after 10 full eval runs (`docs/eval-plan.md`, "Running it").
- **Executor (L33).** Claude Opus 5.5 at medium effort runs `/sprint-zero`. How it behaves at that effort isn't measured, so a tutor session reviews the work after each stage.
- **The demo recording (L25, L29).** The Playwright recording script is not part of this build. It is written after QA passes, in a separate session, and it relies on test ids, never on text the model writes. The build's part is the control handles and the 1920x1080 layout in `docs/user-stories.md`, "Control handles".
- **Searching the code.** The build's folders (`/app/`, `/lib/`, `/evals/`, `/scripts/`, `/tests/`, `/migrations/`, `/public/`) are gitignored, and a search from the repo root skips gitignored folders. Search them with `rg --no-ignore`, and list files with `find`. An empty result from a plain search proves nothing about the build's code.

## Who reads what

`backend-engineer`, `frontend-engineer` and `qa-engineer` each read all seven spec files: this file, `docs/prd.md`, `docs/decisions.md`, `docs/user-stories.md`, `docs/api-contract.md`, `docs/eval-plan.md` and `docs/reference-brief.md` (L1 as amended). Where `docs/user-stories.md` names a page address, a label or where log out lands, it governs over the defaults in the kit's agent files. There is no landing page: `/` redirects to `/login` when signed out and to `/review` when signed in (L21).

## Scoping reply (verbatim)

MVP, web-app, nextjs, supabase. The app is called QuickBucks. It replaces QuickBooks for a solo consultant: the goal is easy expense capture and a defensible file to hand an accountant at tax time. The core loop: sign in, upload a credit card statement PDF, and Claude (claude-sonnet-5-5) reads every transaction into a Review queue. Each row shows the date, the amount, a cleaned-up vendor name, and a suggested IRS Schedule C category, with a marker that says whether a saved RULE or the model chose it. In the queue I can edit the vendor or category, must add a business purpose before a row can post, and can exclude a row as personal or as a transfer (card payments like "Thank You Web $1,000" are transfers, never income or expenses). Saving a category for a vendor saves a vendor-to-category rule. On the next statement, a rule fills in that vendor's category automatically (marked RULE); it stays editable in Review, and changing it there updates the rule. Claude only categorizes vendors with no rule. A statement that was already uploaded is refused, not imported twice. Posting a row moves it to the ledger, and every posted row keeps a link to the statement and line it came from. The ledger is a spreadsheet-style view: one tab per month plus a Year tab, with columns for date, vendor, category, amount and supporting notes, and totals; plus a summary grid of categories by month. Clicking a summary total lists the rows behind it. Clicking a row opens its detail panel, where I can edit any field. Every edit to a posted row needs a one-line reason and is written to an append-only audit log (who, when, field, old value, new value, reason) that the database itself refuses to update or delete; the detail panel shows the row's full history. If I change an amount, the row is marked "amount changed." Posted rows are never deleted, only voided: a void row stays visible, marked void, out of the totals, with the void in the log. Review-queue edits before posting are not logged. Export: I pick one month, several months or the whole year and download an .xlsx with one tab per month plus a Summary tab, which I can open in Google Sheets; keep the year-to-date CSV grouped by Schedule C category with totals for the accountant. Name each export with its date range and export date. Supabase is the only source of truth; exports are copies. Sign-in is Google plus email/password (QA needs email/password because Google blocks automated login). Seed the app with a synthetic statement PDF, never real card data. Exclude: an "Open in Google Sheets" button and any Google Sheets sync, receipt photos, email-in or text-in capture, mileage, budgets and alerts, Vercel deploy, year lock after filing, splitting a charge into business and personal parts, income and invoicing, bank feeds (Plaid), multiple users, reconciliation, and any reports beyond the grid, the .xlsx and the CSV.



## Requirements

> **Every requirement below must appear in `docs/prd.md` and be covered by a user story. Do not drop, merge or reword any R-number.**

### Capture and Review

- **R1** I upload a credit card statement PDF. Claude (`claude-sonnet-5-5`) reads every transaction into a Review queue.
- **R2** Each Review row shows the date, the amount, a cleaned-up vendor name and a suggested IRS Schedule C category.
- **R3** Each Review row shows who chose the category: **RULE** (a saved vendor rule) or **MODEL** (Claude).
  - _Note (R36):_ a category filled in from a card's finance-charge answer also shows **RULE**.
- **R4** In Review I can edit the vendor and the category.
- **R5** A row cannot post until it has a business purpose.
- **R6** I can exclude a row as Personal or Transfer, and an excluded row never posts. Card payments (like "Thank You Web $1,000") are Transfers, never income or expenses. The app pre-marks card payments as Transfer; I can change it.
- **R7** Edits in Review before posting are not logged.
- **R29** After reading a statement, the app checks the extraction against the statement's own summary: the number of transactions, the total of charges and the total of credits. The check is done in code, not by the model. If any figure doesn't match, the import is flagged at the top of the Review queue, showing the statement figure, the extracted figure and the difference, and no row from that statement can post until I fix the rows or confirm the import anyway (the confirmation is logged with a one-line reason). If the statement shows no summary to check against, the import says so. Where the statement prints them, it also checks the balance equation (previous balance, payments, credits, purchases, fees, interest, new balance) and any section subtotals.
  - _Note:_ For this check, a posted row counts at the amount it had when it posted. Later ledger edits and voids don't change the statement's figures; the audit log records them.
- **R30** Extraction never silently drops rows. A statement of any length is read in full, and a cut-off or unreadable model reply is an error I can see, never a short or empty list.
  - _Note:_ If neither the summary check (R29) nor the line check (R31) could run, the import is flagged as unverified, and no row from that statement can post until I confirm the import anyway (the confirmation is logged with a one-line reason).
- **R31** Code reads the PDF's text layer on its own and matches it line by line against the extracted rows. A statement line with no row is flagged as missed, and a row with no statement line is flagged as possibly invented. If the PDF has no text layer, the import says this check couldn't run.
- **R32** The build includes synthetic test statements with known answers: short, about 60 rows, 150+ rows, a transaction split across a page, and a payment and a refund. QA checks that extraction matches each one exactly.

### Vendor rules

- **R8** Saving a category for a vendor saves a vendor-to-category rule.
  - _Note (R10):_ choosing **Just this once** or **Vendor varies**, or posting a row from a Varies vendor, saves no rule.
- **R9** On later statements, a rule fills in that vendor's category, marked RULE. Claude is asked only about vendors with no rule. A vendor matches its rule when the names agree after ignoring case and punctuation, the same comparison the eval uses for vendor cleanup.
- **R10** A rule-filled category stays editable in Review. Whenever I change a category by hand in Review, I choose one of three: **Update rule** (the vendor's rule now points to the new category, or a new rule is saved; a Varies vendor gets a rule again), **Just this once** (only this row changes; the vendor's rule, if any, stays, and no rule is saved), or **Vendor varies** (the vendor's rule is removed; from then on Claude suggests its category each time, marked MODEL, and posting its rows saves no rule). If I post a row whose category I changed without choosing, it counts as **Update rule**, except for a Varies vendor, where it counts as **Just this once** and the vendor stays Varies.
  - _Note (R36):_ R8 and R10 don't apply to finance-charge rows. Editing one in Review changes only that row. It saves no vendor rule and doesn't change the card's answer.
- **R37** Vendor cleanup keeps sub-brands that the statement prints differently as separate vendors, for example Google Ads and Google Cloud, or Amazon Marketplace and Amazon Web Services. Each has its own rule.

### Duplicates and provenance

- **R11** A statement is refused as a duplicate if its file is identical to one already imported (same file hash), or if it covers the same card (last four digits) and the same statement period as one already imported. Nothing is imported twice.
  - _Note:_ A statement with no posted rows can be discarded. Its Review rows leave the queue, the record stays marked Discarded (nothing is deleted), the discard is logged, and a discarded statement no longer counts as a duplicate.
- **R12** Posting moves a row to the ledger. Every posted row links to the statement and line it came from.
  - _Note:_ A row added by hand that has no statement line behind it links to its statement only, and its source reads "added by hand".

### Ledger view

- **R13** The ledger is a spreadsheet-style view: one tab per month plus a Year tab, with columns for date, vendor, category, amount and supporting notes, and totals.
- **R14** A summary grid shows categories by month.
- **R15** Clicking a summary total lists the rows behind it.
- **R16** Clicking a ledger row opens a detail panel where I can edit any field.

### Audit trail

- **R17** Every edit to a posted row needs a one-line reason.
- **R18** Every edit to a posted row writes an audit-log entry: who, when, field, old value, new value, reason.
- **R19** The database itself refuses to update or delete audit-log entries (enforced in Postgres, not only in the app).
- **R20** The detail panel shows the row's full edit history.
- **R21** Changing an amount marks the row "amount changed".
- **R22** Posted rows are never deleted, only voided. A void row stays visible, is marked void, is left out of totals, and the void is logged.

### Export

- **R23** I export one month, several months or the whole year as an .xlsx with one tab per month plus a Summary tab. The file opens in Google Sheets.
- **R24** I export a year-to-date CSV grouped by Schedule C category, with totals.
- **R25** Each export's file name includes its date range and the export date.
- **R26** Supabase is the only source of truth. Exports are copies.

### Sign-in and data

- **R27** Sign-in works with Google and with email/password. QA uses email/password.
- **R28** The app is seeded with a synthetic statement PDF, never real card data. Its summary (transaction count, total charges, total credits) and its balance equation must match its lines, so it passes the R29 check.


### Extraction output

- **R34** Every extracted row has a signed amount and a direction (charge or credit). Payments and refunds are credits.

### Categories

- **R35** The category list is fixed and is exactly these 21. Each maps to an IRS Schedule C line. Transfer and Personal are exclusions (R6), not categories. I use the standard mileage rate, so the app pre-marks gas and car repairs as Personal; I can change it.
  1. Advertising (line 8)
  2. Parking and tolls (line 9)
  3. Commissions and fees (line 10)
  4. Contract labor (line 11)
  5. Insurance, other than health (line 15)
  6. Interest: other (line 16b)
  7. Legal and professional services (line 17)
  8. Office expense (line 18)
  9. Rent or lease: equipment (line 20a)
  10. Rent or lease: other business property (line 20b)
  11. Repairs and maintenance (line 21)
  12. Supplies (line 22)
  13. Taxes and licenses (line 23)
  14. Travel (line 24a)
  15. Deductible meals (line 24b)
  16. Utilities (line 25)
  17. Software and subscriptions (line 27b, other expenses)
  18. Education and training (line 27b, other expenses)
  19. Dues and memberships (line 27b, other expenses)
  20. Bank and card fees (line 27b, other expenses)
  21. Books and publications (line 27b, other expenses)

### Cards

- **R36** I may upload statements from more than one card. The first time the app imports a statement from a card it hasn't seen (by last four digits), it asks once whether finance charges on that card (interest and card fees) are a business expense, and saves the answer for that card. If yes, those charges are pre-categorized (interest as Interest: other, fees as Bank and card fees) and marked RULE, ahead of any vendor rule. If no, they still appear in Review, uncategorized and pre-marked Personal, and I can change that.

### Evaluation

- **R33** The build includes a gold eval set in `evals/`, described in `docs/eval-plan.md`. Each case's answer key is written first and its statement PDF is generated from that key, so the ground truth is exact and no model or person reads the PDF to make it. The set covers every R32 case, at least two statement layouts, a scanned PDF with no text layer (R31's "check couldn't run" path), vendors that do and do not match a saved rule (R9), and cards whose finance charges are answered yes and no (R36). One script runs extraction on every case and prints a scorecard in two tiers:
  - **Capture (hard gate, must be exact):** every row's date, amount and direction (charge or credit) matches the key, with no missed rows and no invented rows. Anything less fails the build.
  - **Judgment (measured against a bar):** the suggested Schedule C category agrees with the key on at least 90% of rows, card payments are marked Transfer on 100% of rows, and every finance charge is handled by its card's answer (R36) on 100% of rows: categorized and marked RULE on a card answered yes, uncategorized and pre-marked Personal on a card answered no. Vendor-name cleanup is scored and reported but has no bar.
  - **Ownership:** the backend engineer builds `evals/` (the answer keys, the PDFs generated from them, and the runner script) by following `docs/eval-plan.md`. QA runs the script and includes the scorecard in its report.

## Definition of done

The build is done when all four of these hold:

1. Every R-number (R1–R37) traces to at least one user story, and QA reports that story as passing.
2. The R33 gold eval set passes: the capture tier is exact on every case, category agreement is at least 90%, Transfer marking is 100%, and finance-charge handling is 100%.
3. The demo runs end to end on the seed statement (R28): sign in, upload, answer the finance-charge question (R36), review, post, view the ledger, edit a posted row with a reason, void a row, and export the .xlsx and the CSV.
4. Anything QA could not check is reported as untested, with a matching click-through item for the user. Nothing untested is reported as passing.

Notes on reading these four (2026-12-21):

- Every Must-have story is gated on its own result. That includes US-03, US-04, US-31 and US-32, which trace to no R-number. US-31 (reading progress) and US-32 (**Post all ready**) are Must-have for this build (L27).
- A Should-have story that wasn't built (US-33, US-34, US-35) is reported as "not built". That is not a failure.
- Manual checks for the user (Google sign-in, opening the .xlsx in Google Sheets) are reported separately as untested, each with a click-through item. They are not part of QA's pass for R27 or R23.
- For item 3, QA walks the loop as the demo user on the seed statement, then runs `npm run reset-demo` so the demo starts clean. QA's API tests use its own `qa-test-*` user (L32 as amended).
- For item 2, the rule for repeat runs is in `docs/eval-plan.md`, "Running it".
