# Decisions

_Sprint Zero build compared to QuickBooks Solopreneur, with an earlier private prototype (QuickBucks v1) as the code reference. Level: MVP._

## Why this document exists

QuickBucks replaces QuickBooks for one solo consultant who needs two things: easy capture of card expenses, and a defensible file to hand an accountant at tax time. QuickBooks Solopreneur is a broad bookkeeping product, and the earlier private prototype was a quick one that wrote to Google Sheets. This build keeps the core loop from `docs/scope.md`: upload a statement, review, post, view the ledger, keep an audit trail, and export. It cuts almost everything else, so the loop works end to end at MVP with real data and real sign-in. In a few places it goes further than QuickBooks: a required business purpose, an audit log the app can't alter, void-only corrections, and a link from every row back to its statement line. This document records each cut and each deliberate choice, and why.

## Scope decisions

### Statement upload instead of a bank feed

- **Reference does:** QuickBooks connects bank and card accounts and downloads transactions automatically.
- **We chose to:** read an uploaded credit card statement PDF with Claude, and exclude bank feeds (Plaid).
- **Reason:** Bank feeds are excluded in `docs/scope.md`. The statement upload is the first step of the core loop, and the statement's own printed summary gives the app something to check the extraction against (R29), which a feed doesn't.

### Model suggestions plus saved vendor rules, not crowd data

- **Reference does:** QuickBooks suggests categories from the user's history and from other customers' choices, and offers up to 30 rules that can rename, mark business or personal, and set a category.
- **We chose to:** have Claude suggest a category only for vendors with no saved rule, and save a vendor-to-category rule whenever the user saves a category in Review (R8–R10). Rules set the category only.
- **Reason:** One user has no crowd to learn from. Vendor rules are the core loop's way of cutting repeat work, and at MVP one kind of rule is enough. Renaming and business-or-personal rules aren't needed, because the app already cleans vendor names and pre-marks card payments, gas and car repairs.

### A fixed list of 21 Schedule C categories

- **Reference does:** QuickBooks starts from Schedule C categories and lets the user add, edit or hide them. The earlier private prototype used whatever categories were in the user's Sheet and flagged any new one Claude invented.
- **We chose to:** ship exactly the 21 categories in R35, each mapped to a Schedule C line. A model suggestion outside the list leaves the row uncategorized, so it can't post until the user picks a category. There is no new-category alert.
- **Reason:** Editable or custom categories are excluded in `docs/scope.md`. A fixed list keeps every posted row on a real tax line and keeps the eval's answer keys stable. Editable categories are the first planned revision.

### Business versus personal as an exclusion, not a type on every row

- **Reference does:** QuickBooks puts a Business or Personal type on every transaction.
- **We chose to:** treat Personal and Transfer as exclusions in Review (R6). An excluded row never posts. Card payments arrive pre-marked Transfer, and gas and car repairs arrive pre-marked Personal (R35).
- **Reason:** The ledger holds only business expenses, which is what the accountant needs. Pre-marking follows the consultant's use of the standard mileage rate.

### Post row by row, with bulk posting as a should-have

- **Reference does:** The earlier private prototype approves rows one at a time or all at once.
- **We chose to:** require a business purpose on every row before it posts (R5), and make posting all ready rows at once a should-have story (US-32), not a must-have.
- **Reason:** The business purpose is what makes each posted row defensible, and it belongs to the core loop. Bulk posting saves clicks but isn't needed for the loop to work at MVP.
- **Changed 2026-12-21 (ledger L27):** US-32 is Must-have for this build. A 60–90 second demo can't hold typing and posting 15 rows one at a time.

### A stronger duplicate check

- **Reference does:** The earlier private prototype refuses a statement only if its file name was already logged, so a renamed file gets through.
- **We chose to:** refuse a statement whose file is identical to one already imported, or that covers the same card and statement period (R11).
- **Reason:** Importing a statement twice would double every number the accountant sees. That breaks the core loop's promise of a defensible file, so the check has to hold.

### No month-mismatch warning

- **Reference does:** The earlier private prototype warns when the statement's period doesn't match the month the user selected.
- **We chose to:** drop month selection. Each row lands on the month tab for its own transaction date.
- **Reason:** With month tabs filled from transaction dates, there is no month to mismatch, so the warning has nothing to warn about.

### An in-app ledger and .xlsx export instead of Google Sheets sync

- **Reference does:** The earlier private prototype appends approved rows to a Google Sheet with a tab per month and a Summary tab, and creates the yearly Sheet itself.
- **We chose to:** keep the ledger in the app, as month tabs, a Year tab and a summary grid, and export an .xlsx that opens in Google Sheets (R13–R15, R23). There is no Sheets sync and no "Open in Google Sheets" button.
- **Reason:** Sheets sync and the button are excluded in `docs/scope.md`. Supabase is the only source of truth (R26). Edits made in a Sheet would never come back to the app, so the export is a copy, not a second ledger.

### No Client or Source Account columns

- **Reference does:** The earlier private prototype has a Source Account column, and from 2026 a Client column.
- **We chose to:** show date, vendor, category, amount and supporting notes (R13). The card a row came from is shown through its link to its statement (R12).
- **Reason:** These are the columns the core loop and the accountant need at MVP. The card already travels with each row through its statement link. A Client field is planned as a refinement (item 4 of "What we'd add next" below).

### Ledger grid, .xlsx and CSV are the only reports

- **Reference does:** QuickBooks offers profit and loss, balance sheet, cash flow, tax summary and Schedule C reports, depending on tier.
- **We chose to:** offer the ledger grid, the category-by-month summary with drill-down, the .xlsx and the year-to-date CSV grouped by Schedule C category (R14, R15, R23, R24).
- **Reason:** Any reports beyond these are excluded in `docs/scope.md`. The CSV by Schedule C category is what the accountant files from.

### Statement history and reading progress are should-haves

- **Reference does:** The earlier private prototype shows live progress while parsing and keeps a log of processed statements.
- **We chose to:** make both should-have stories (US-31 and US-33).
- **Reason:** Both help with long statements and with knowing which months are done, but the core loop works without them at MVP.
- **Changed 2026-12-21 (ledger L27):** US-31 (reading progress) is Must-have for this build, because the reading wait is on camera. US-33 stays a should-have.

### No success screen

- **Reference does:** The earlier private prototype shows a post-sync summary with the count, total and a link to the Sheet.
- **We chose to:** show the result in the ledger itself. Posted rows appear on their month tab, and the totals update.
- **Reason:** With no sync step, the ledger is the confirmation. A separate screen adds nothing to the core loop at MVP.

### A seeded demo statement instead of a no-key demo mode

- **Reference does:** The earlier private prototype's "Try Demo" loads 15 sample transactions without calling Claude.
- **We chose to:** seed the app with a synthetic statement PDF, the same one the eval tests (R28, eval case C09). The demo runs the real extraction, so it needs the Anthropic API key.
- **As built:** `npm run seed` creates the demo user and nothing else. The demo statement is `evals/cases/C09/statement.pdf`, which the user uploads, so the demo account starts with an empty Review queue.
- **Reason:** The Definition of done requires the demo to run end to end on the seed statement. A fake demo that skips extraction would show the core loop without proving it.

### One user, no accountant access

- **Reference does:** QuickBooks lets the user invite an accountant by email, on its higher tier.
- **We chose to:** support one user only. The accountant receives the exports.
- **Reason:** Multiple users are excluded in `docs/scope.md`. The exports are the handoff, and Supabase stays the only source of truth.

### No reconciliation over time

- **Reference does:** QuickBooks offers bank reconciliation on its higher tiers.
- **We chose to:** leave out reconciling balances over time. The app checks each statement's extracted rows against that statement's own printed summary (R29), which is a different job.
- **Reason:** Reconciliation is excluded in `docs/scope.md`. The per-statement check belongs to the core loop, because it guards extraction.

### Excluded capture channels and tracking: receipts, email-in, mileage, budgets

- **Reference does:** QuickBooks captures receipt photos and tracks mileage by GPS. Budgets and alerts are common in the category.
- **We chose to:** leave out receipt photos, email-in or text-in capture, mileage, and budgets and alerts.
- **Reason:** All four are excluded in `docs/scope.md`. Mileage is also covered another way: the consultant uses the standard mileage rate, which is why gas and car repairs are pre-marked Personal.

### No income, invoicing, sales tax, bill pay or 1099s

- **Reference does:** QuickBooks sends invoices and takes payments, calculates sales tax, pays bills, and prepares contractor 1099s.
- **We chose to:** track business expenses only.
- **Reason:** Income and invoicing are excluded in `docs/scope.md`. The rest sits outside the core loop, which is expense capture for one consultant.

### No year lock or split charges

- **Reference does:** Bookkeeping tools commonly lock a closed year, and they can split one charge into business and personal parts.
- **We chose to:** leave out both. A posted row can be edited with a reason, or voided.
- **Reason:** Both are excluded in `docs/scope.md` and are planned as refinements. The audit log (R17–R22) keeps every edit to a past year visible until a lock exists.

### No tax filing, AI chat, goals or mobile app

- **Reference does:** QuickBooks offers TurboTax-powered filing, an AI chat assistant, business goals and a mobile app.
- **We chose to:** leave out all four.
- **Reason:** None is part of the core loop. The accountant files the taxes, and the web app runs on the consultant's machine at MVP.

### Runs locally, built deploy-ready

- **Reference does:** QuickBooks is a hosted service.
- **We chose to:** run the app on the consultant's own machine against a hosted Supabase project at MVP, and build it so a later deploy needs configuration, not a rewrite.
- **Reason:** Vercel deploy is excluded in `docs/scope.md`, and MVP proves the loop works. Building deploy-ready now costs little, because data and files already live in Supabase. Retrofitting later would mean hunting down every hard-coded address and local file.
- **What deploy-ready means here:**
  1. Every URL and key comes from environment variables listed in `.env.example`. Nothing is hard-coded, including the site origin and the Supabase project. The eight names are in `docs/scope.md`, "Build environment" (L5).
  2. Nothing is written to local disk. Statements live in Supabase Storage; exports stream straight to the response.
  3. Extraction stays its own call, and its progress and result live in the statement record. If a host cuts off long requests, a background job can replace that one handler without changing the client or any other endpoint. This is the one part of a deploy that may need code.
  4. One Supabase project per environment. Local development uses the current project; a deploy gets its own.
  5. Sign-in stays on everywhere. Turning email confirmation back on and closing public sign-up are Supabase settings changed at deploy time, not code.

## Technical decisions

### Stack: Next.js with Supabase

- **We chose:** one Next.js app that serves both the screens and the API, with data in hosted Supabase Postgres, sign-in through Supabase Auth (Google and email/password, R27), and uploaded statements stored in Supabase.
- **Reason:** `docs/scope.md` sets `web-app`, `nextjs` and `supabase`. Supabase gives a real hosted database the consultant can inspect, and it can enforce the audit log's rules itself (R19). The cost is setup: the consultant must create a Supabase project and fill in a `.env`, including an Anthropic API key, before the app runs. Sprint Zero ships from a small catalog of profiles so the build stays predictable.

### Testing: Playwright via MCP, plus the gold eval

- **We chose:** Playwright, driven by the QA sub-agent through the Playwright MCP, for the sign-in steps and the core loop in a real browser. QA also runs the gold eval script in `evals/` and puts its scorecard in its report (R33).
- **Reason:** Browser-driven tests catch the real user journey, including signing in and staying signed in. MCP means the agent drives the browser without anyone wiring a test framework by hand. The browser can't tell whether extraction is accurate, so the eval measures that against answer keys. QA signs in with email and password, because Google blocks automated sign-in. Google sign-in is reported as untested, with a click-through item for the consultant.

### Build level: MVP

- **We chose:** MVP.
- **Reason:** The goal is a working tool for the consultant's real books: real sign-in, real data in Supabase, and the core loop working end to end from upload to export.

### The extraction checks are core loop, with full error handling

- **We chose:** to build the checks against the statement's printed summary (R29), the guarantee that no rows are dropped (R30), and the line-by-line text check (R31) as core-loop features. They are done in code, not by the model, and they have full error handling at MVP.
- **Reason:** `docs/scope.md` says R29–R31 are core loop and not "other endpoints". Sprint Zero lets an MVP keep other endpoints minimal. These checks are what stop a missed or invented row from reaching the accountant, so they don't get that allowance.

### The gold eval is a build task

- **We chose:** to have the backend engineer build `evals/` from `docs/eval-plan.md`. Each case's answer key is written first and its statement PDF is generated from the key. The eval runs the same extraction code as the upload.
- **Reason:** Item 2 of the Definition of done can't be met without it. The demo statement is eval case C09, so it is the one the eval tested. (As built, the seed script does not load it; the user uploads it. See "A seeded demo statement" above.)

### Amounts are signed, with a direction on every row

- **We chose:** to give every extracted row a signed amount and a direction, charge or credit (R34).
- **Reason:** The earlier private prototype stored every amount as a positive string, so it couldn't represent payments, refunds or credits. Transfers (R6) and the check of charge and credit totals (R29) both need signs from the first extraction.

### The audit log is enforced by the database

- **We chose:** to have the database itself refuse any change to or deletion of an audit-log entry, not just the app (R19).
- **Reason:** A log that a bug in the app could rewrite isn't defensible. The rule has to hold even if a command reaches the database directly.

### A posted row's statement link may be empty in the database

- **We chose:** to allow a posted row's link to its statement to be empty in the database, with a source field set to "statement" on every row in this build. The app still requires the link on every row it posts (R12).
- **Reason:** Cash entry is planned for the first revision (item 2 of "What we'd add next" below). A refinement may only add to the database, never change an existing column. Cash rows have no statement, so the baseline must already allow a row without one, or cash entry couldn't be added later. A row added by hand in Review with no statement line behind it has a statement but no line, so the line link is nullable too, and its provenance shows "added by hand". A row added to fix a missed line keeps that line's page, line and original text (decision D5 below).

### A statement with nothing posted can be discarded, never deleted

- **We chose:** to let the consultant discard a statement that has no posted rows, with a one-line reason (US-43). Its Review rows leave the queue, the statement stays on record marked Discarded, and the discard is written to the audit log. Nothing is deleted. Once any row from the statement has posted, it can't be discarded. A discarded statement doesn't count in either duplicate check (R11).
- **Reason:** A statement can read without error and still be wrong, for example with the wrong period or garbage rows. Without a discard, R11 would refuse a corrected re-upload forever, because the bad import already holds the file hash and the card and period. Keeping the record, rather than deleting it, means the audit log's entry for the discard always points to a statement that still exists, and the accountant can see what was set aside and why.

### The demo reset retires the demo account instead of deleting it

- **We chose:** to provide `npm run reset-demo`, which renames the demo account's email to a dated "retired" address, leaves its rows and audit log untouched, and creates a fresh demo user with the standard email and password. It never touches any other account. The retired address carries the date and the time, because a demo take needs a reset first and several resets in one day are normal. The reset is safe to run again: with no active demo user, it creates one (T3). The demo user is `demo@example.com`, and its password comes from `DEMO_USER_PASSWORD` and is never printed (L32, K4).
- **Reason:** The duplicate check (R11) stops the demo user from uploading the seed statement twice, so repeat demos need a fresh user. Deleting the old user would mean deleting its audit-log entries, which the database refuses (R19). Retiring the account deletes nothing.

### A card's finance-charge answer can't be changed in this build

- **We chose:** to ask once per card whether its finance charges are a business expense, save the answer, and offer no way to change it (R36). A wrong answer is fixed row by row in Review.
- **Reason:** The consultant has one main card, whose finance charges count, and a few low-volume cards, whose finance charges don't. The answer rarely changes, so a screen to change it isn't needed for the core loop at MVP. Changing the saved answer is proposed for the first revision (item 3 of "What we'd add next" below).

### Posting a row saves a vendor rule

- **We chose:** to save a rule from a vendor to its posted category whenever a row posts and that vendor has no rule yet and isn't marked Varies, whether Claude suggested the category or the consultant picked it (R8). Finance charges are left out. So is a row whose stored choice is **Just this once** (decision D2 below).
- **Reason:** Nothing posts without the consultant's review: every row needs a business purpose and a deliberate **Post**. Posting is the consultant confirming the category, so it is as good a source for a rule as picking the category by hand. Rules then build up from every statement, which is what makes the third statement mostly RULE (PRD goal 4).

### A vendor can vary

- **We chose:** to offer three choices whenever the consultant changes a category in Review: **Update rule**, **Just this once** (the rule stays) and **Vendor varies** (the rule is removed) (R10). Posting a changed row without choosing counts as **Update rule**, except for a Varies vendor, where it counts as **Just this once**. Leaving Varies always takes a deliberate **Update rule**, so a vendor never stops varying by accident. A Varies vendor is never filled in by a rule: Claude suggests its category each time, and posting saves no rule. Vendor cleanup also keeps sub-brands the statement prints differently as separate vendors, each with its own rule (R37).
- **Reason:** One vendor name can cover different kinds of spending. Google Ads is advertising and Google Cloud is software, so they stay separate vendors with separate rules. Amazon Marketplace can be Supplies one month and Office expense the next, so a single rule would be wrong half the time. A wrong rule is worse than no rule, because a RULE marker invites less scrutiny than a MODEL suggestion.

### Editing a finance-charge row changes only that row

- **We chose:** to have an edit to a finance-charge row in Review change only that row. It saves no vendor rule and doesn't change the card's answer.
- **Reason:** A category filled in from the card's answer is marked RULE (the R3 note). Without this exception, R10 would update a rule when that category is edited, and R8 would save a vendor rule for an interest charge. Interest is a feature of the card, not of a vendor, so editing one row shouldn't change how future statements are handled. This is a deliberate exception to R8 and R10 for finance charges only.

## Decisions from the wargame (2026-12-21)

The spec was wargamed, red-teamed by a different model, and integrated before the build. The operator approved every decision here on 2026-12-21. L-numbers are items in the wargame's assumptions ledger, and D-, S- and T-numbers are from the integration order. The contract, the eval plan and `docs/scope.md` hold the detail. This section records what was chosen and why.

### Build in three stages, backend first (L4, L34, L36)

- **We chose:** backend stage 1 (scaffold, migration, extraction, evals), then backend stage 2 (API routes, seed, reset-demo), then the frontend, each as its own spawn, never in parallel.
- **Reason:** The kit spawns both engineers in one turn and also wants the backend to scaffold first. Two scaffolds in one folder collide. One backend spawn also can't hold 27 endpoints, the extraction module and about 340 answer-key rows, and the eval would be built last and thin. The cost is wall-clock time.

### The app lives at the repo root and is not committed here (L2, L3)

- **We chose:** the repo root as the Next.js project root, scaffolded by hand, with every generated path in `.gitignore` and no automatic commits. The app moves to its own repo, `lozierk/QuickBucks`, after the operator's manual test.
- **Reason:** The contract's paths only work from one root, and this repo is public. Build output published by accident can't be taken back.

### Secret key on the server, row-level security on with no policies (L8)

- **We chose:** route handlers and scripts use the secret key and filter by `user_id`. Every table has row-level security on and no policies.
- **Reason:** The publishable key ships to the browser. Without row-level security, anyone holding it could insert a fake audit entry or change a ledger row through Supabase's REST interface, bypassing the API. This overrides the kit's "seed script only" line.

### Multi-write actions are database functions (L9, S2, D8)

- **We chose:** one Postgres function, called through `rpc`, for each of: a ledger edit with its audit entries, a void, a post, post-all, a discard, confirm-import and a read's final save.
- **Reason:** `supabase-js` can't wrap two writes in one transaction. A function is one transaction, it is where a lock goes, and it works unchanged on a serverless host, which the `pg` client in route handlers does not. The cost is more SQL to read.

### Guards for overlapping actions, without timed concurrency tests (D8)

- **We chose:** seven guards, all inside those functions or the upload handler: each upload at a path built from its own statement id; the card answer rechecked inside the read's final save; a unique index on card and period for ready statements; an attempt id on every read; post and post-all locking the statement and rechecking inside the transaction; edit and void locking the row; and an identical-bytes conflict answered with the existing record. QA tests the first two, which are deterministic. The tutor verifies the rest by reading the functions.
- **Reason:** This is a one-user app. The overlaps are a second tab, a retry or a stalled read, and each has a cheap guard. A harness that races requests on a timer would outweigh the fixes, so timed concurrency tests were turned down with the operator's sign-off.

### The category call includes Varies vendors (D1, L15 as amended)

- **We chose:** to read the rows in one call and categorize in a second, which covers every non-finance row whose vendor has no category rule, Varies vendors included.
- **Reason:** R9 says Claude is asked only about vendors with no rule, and R10 says a Varies vendor gets a fresh MODEL suggestion each time. A Varies vendor has no category rule, so both hold. Leaving Varies out of the call would have made R10 impossible.

### "Just this once" is remembered (D2)

- **We chose:** to store the user's rule choice on the Review row and skip the save-a-rule step at posting when it is **Just this once**.
- **Reason:** Without it, choosing **Just this once** for a new vendor, reloading and posting saved the very rule the user declined, which R8's note forbids.

### An import nothing could verify blocks posting (D3, L12)

- **We chose:** when the summary check finds no summary and the line check can't run, to flag the import as unverified and block posting until the user confirms it with a logged reason. Code also counts the PDF's physical pages and requires rows or an explicit "no transactions" marker for every one.
- **Reason:** A scan with no printed summary gives the app nothing to check a model's reading against, and the model's own marker can't certify that it read everything. The same confirm-and-log mechanism as a mismatch keeps the decision with the user and on the record. The eval set stays at nine cases; a unit test covers the combination.

### Each row carries an immutable statement component (D4, L14)

- **We chose:** to store on every row what the statement says it is (`purchase`, `payment`, `credit`, `fee` or `interest`), to compute R29's figures from that, to take a posted row's direction from the sign of `amount_at_posting`, and to have the database refuse any change to `amount_at_posting`.
- **Reason:** The check has to stay true to the statement whatever the user does later. Computing it from the editable exclusion or direction let a Review edit or a ledger edit move a statement's totals.

### A repaired missed line keeps its link (D5, L31)

- **We chose:** to store the missed line's page, line and original text on a row added from it, and to match the line check by page and line before content. `line` means the nth transaction on its page.
- **Reason:** Otherwise repairing one of two identical charges could clear the wrong missed line, and the repaired row lost the source link R12 promises.

### The eval repeat rule (D6, L20)

- **We chose:** no reruns for capture or for the exact bars; a miss is fixed in code and followed by two clean full runs in a row. Category agreement from 87% to 93% gets two more runs and passes on two of three. The build stops for the operator after 10 full runs, counted in `evals/runs.log`.
- **Reason:** A hard gate that can be passed by running again isn't a gate. The old "within 3 points of its bar" rule also triggered on a perfect 100%, and gave no verdict for a mixed result.

### The banner always shows the check's result (D7)

- **We chose:** a green "Statement totals match" banner on a match, in place of no banner.
- **Reason:** The PRD said no banner and two stories said a green one. A visible result is also what the demo and QA can assert.

### Stuck reads, duplicates and long files (L10, L11, L17, S3, S5)

- **We chose:** a read older than 10 minutes counts as failed and can be retried; a card-and-period duplicate found mid-read is kept as a failed record with `error_code: duplicate_period`; a statement that was uploaded but never read, or that failed, is listed above the queue with buttons to read, retry or discard it; long statements are read in page ranges with the whole PDF attached and rows keyed by page and line; and uploads over 100 pages are refused.
- **Reason:** Each closes a way for a statement to be locked out with no screen that can free it, or for a row to be read twice or not at all. Keeping the duplicate's record means the client learns the outcome by polling, which the deploy-ready rule requires. The API accepts PDFs of up to 600 pages, but the whole file is resent with every piece, so 100 keeps a read bounded.

### Vendor key, default year and time zone (L16, L18, L19, S6)

- **We chose:** one shared `vendorKey` function (lowercase, accents removed, "&" to "and", other punctuation to a space); the ledger and the CSV open on the newest year with posted rows, with a year choice in the Export panel; and "today" computed in `APP_TIME_ZONE`, default `America/New_York`.
- **Reason:** "Google-Ads" must give the same key in the app and the eval. A current-year default would open an empty ledger on 1 January, and a UTC "today" stamps evening exports with tomorrow's date.

### No landing page, and a client page for the Google callback (L21, L24, S9)

- **We chose:** no landing page, product pages at `/review` and `/ledger`, log out to `/login`, and `/auth/callback` as a client page that is reachable while signed out.
- **Reason:** The kit's defaults (a marketing page with fake customer logos, routes under `/app/*`) contradict the stories. The kit's browser-only Supabase client can't support a server route that exchanges the code.

### The demo user, QA's users and the shared project (L28, L32 as amended)

- **We chose:** one Supabase project for development, QA and the demo. QA's API tests use its own `qa-test-*` user. QA walks Definition of done item 3 as the demo user and then runs `reset-demo`. Leftover test users are accepted.
- **Reason:** US-27 is about the demo user, so only a walk as that user proves it, and the reset is what leaves the demo clean. Test users with audit entries can't be deleted (R19), and real books go into a new project at deploy time anyway.

### Handles for a recording, written later (L25, L29, S10)

- **We chose:** an accessible name and a `data-testid` on every core-loop control, row handles that include the row's id, and a 1920x1080 layout. The recording script itself is written after QA passes, in a separate session.
- **Reason:** The demo runs the real model, so vendor text and row order can change between takes. A script can only rely on ids.

### Decided during the build and QA (2026-12-21 to 2026-12-23)

The spec was frozen while the build ran, so these decisions were kept outside it and added here after QA. The operator made them at the review after each build stage, in a hand test, and at the two QA reviews. The fixes carry the letters they had during the build.

### The summary check is accepted as built (R29)

- **We chose:** to keep the check as the backend engineer built it. It compares the transaction count, total charges, total credits, the net balance equation (previous balance plus every row equals new balance) and any section subtotals. It doesn't compare payments, other credits, purchases, fees and interest one by one.
- **Reason:** The count, both totals, the net balance and the line-by-line check (R31) still catch a wrong amount. The known gap: on a statement with no section subtotals, a fee read as a purchase passes.

### The audit-log test uses savepoints, and counts only a real refusal (R19)

- **We chose:** to run each attempt to change or delete an audit entry in its own savepoint inside one outer transaction, all rolled back. A fix after the review tightened what counts: a refusal needs the database's permission error (`42501`), for the connecting role the message must also say `append-only`, and a failed role switch is a failed check.
- **Reason:** The battle plan said each attempt gets "its own transaction". That would need a committed, made-up audit entry, which the database would then never allow to be deleted.

### Card payments are left out of the category call (D1)

- **We chose:** to leave card payments out of the second model call. They are Transfers with no category.
- **Reason:** D1 says the call covers "every non-finance row whose vendor has no category rule". We read that as not covering card payments.

### An excluded row isn't asked for a purpose or a category

- **We chose:** to have an excluded row report `excluded` as why it can't post, and leave out `no_business_purpose` and `no_category`.
- **Reason:** The contract's own examples show it this way.

### An eval run that names every case is a full run

- **We chose:** to log a `--case` run that names all nine cases and count it toward the limit of ten (a fix after the first backend review).
- **Reason:** Naming every case makes it a full run.

### Malformed values on an edit return `invalid_row`

- **We chose:** to answer a malformed value on either edit endpoint (Review row or ledger row) with `400 invalid_row`. The contract now lists it under both.
- **Reason:** The contract had no code for these values on those endpoints. This reuses a code it already defines instead of returning a 500.

### A statement's `in_review` count leaves out excluded rows

- **We chose:** to have `in_review` count live rows with no exclusion, and `excluded` count the live rows with one. The contract now says so.
- **Reason:** The contract's two examples disagreed. The build followed the one in the statement list.

### A method that isn't allowed still checks sign-in first

- **We chose:** to have the handlers that answer 405 check the token first, so a request without one gets 401. `POST /api/ledger-rows` returns 405 in the contract's error shape.
- **Reason:** The rule is never to skip token verification, and the contract says no such endpoint exists.

### Editing a Review row is one database function

- **We chose:** to run `PATCH /api/review-rows/{id}` as the function `qb_update_review_row`. The contract now names it.
- **Reason:** Two of the rule choices, `update_rule` and `vendor_varies`, write two tables, so the edit has to be one transaction.

### A finance charge categorized by hand stays as the user left it

- **We chose:** to leave such a row alone when its card is later answered "no". Only rows still at `WAITING_ON_CARD` are updated.
- **Reason:** The contract says so.

### A missed line can be added once, only while it is missed (Fix D)

- **We chose:** to accept `from_missed_line_id` only for a line that is still missed, backed by a unique index. This reversed the backend engineer's stage 2 tradeoff 13, which accepted any stored statement line.
- **Reason:** Two requests can't both add the same line.

### Deleting a Review row takes the statement lock (Fix E)

- **We chose:** to make the delete a database function that locks the statement first. This reversed none of the engineer's listed tradeoffs.
- **Reason:** A delete can't slip into the middle of a post, as the contract requires.

### Confirming an import on a statement that isn't ready returns `not_found` (Fix F)

- **We chose:** to return `404 not_found`. This reversed the backend engineer's stage 2 tradeoff 11, which returned `409 nothing_to_confirm`.
- **Reason:** It is the answer the database function gives on its own.

### A ledger row keeps its Review row's id (S10, Fix G)

- **We chose:** to have posting give the ledger row the id of the Review row it came from, through a new additive migration (004). No response changes shape. Rows posted before that migration keep their old ids, and they are test data only.
- **Reason:** The user stories require the ledger row's handles to carry the Review row's id, and posting was giving it a new one. It is safe because a Review row posts at most once and posting is the only way into the ledger.

### Review refreshes after every edit, add or delete (Fix H)

- **We chose:** to have the page fetch the statement and its rows again after each change.
- **Reason:** Each row's **Post** button then reflects the current totals (US-11).

### "Post all ready" covers every statement (US-32, Fix I)

- **We chose:** to post every ready row across all statements. The tab for each statement stays. This reversed the second half of the frontend engineer's tradeoff 4, which posted only the statement on screen.
- **Reason:** It is what the story says.

### An excluded row says it needs nothing more (US-10, Fixes J and L)

- **We chose:** to have the empty Category and Business purpose boxes on an excluded row read "Not needed: excluded". Only the placeholder text changed.
- **Reason:** In the hand test the operator saw "Choose a category" on a card payment, found no category that fit and deleted the row, which broke the statement's totals. Later the operator typed a purpose into excluded rows to try to make them post. No story said how the user learns an excluded row is finished.

### Spaces alone are not a note (Fix K)

- **We chose:** to trim Notes in the ledger's detail panel before comparing and sending, and to show the dash in the ledger only before a note with visible text. The fix is in the page only.
- **Reason:** A note of only spaces was logged as an edit and left a dangling dash in the ledger's Notes column.

### The changed-amount tag reads "Amount changed" (R21)

- **We chose:** to rename the tag after QA. It used to say that the row differed from its statement. The field `differs_from_statement` keeps its name, and the tag behaves as before.
- **Reason:** The tag is a one-way mark, set by any change of amount. In the hand test an amount was changed from 59.99 to 69.99 and back. The tag stayed, on a row that agreed with its statement again, so the old wording was wrong.

### Seven untested criteria went to a second QA pass, and three were accepted

- **We chose:** to test seven of the ten criteria QA's first pass left untested, with no eval run: US-03 c2, US-14 c7, US-16 c3, US-25 c5, US-29 c3, US-06 c5 and US-07 c2. All seven passed. The operator accepted the other three as untested on 2026-12-22, and accepted QA on 2026-12-23.
- **Reason:** Nothing QA exercised on a Must-have story had failed. The three rest on evidence read in the files:
  - **US-05 c4, a cut-off or empty reply:** `lib/extraction/model.js` rejects any reply that doesn't end normally, and the failure takes the `reading_failed` path that QA exercised with a PDF that isn't a statement.
  - **US-27 c1, the seed on a fresh Supabase project:** this is a deploy item. `reset-demo` did create a clean demo user.
  - **US-29 c2, answer keys written before the PDFs:** `evals/make-keys.js` writes each key from a fixed seed and reads no PDF.

### The three stories stay as written, and readiness stays NO

- **We chose:** to leave those three criteria in `docs/user-stories.md` as they are, not marked as manual checks. The kit's result stays "Ready to demo: NO". The build isn't run again to reach a YES, and the kit's launch step isn't run.
- **Reason:** The kit's rule gives NO while any Must-have criterion is untested. The README states the NO, the three criteria and the evidence for each.

### What the second QA pass does not prove

- **We chose:** to accept the pass with two limits on record. US-06 c5 and US-07 c2 were tested on a Review row seeded with no category, so the code that handles an off-list suggestion from the model is still run by no test. The missed line for US-16 c3 was made by deleting a correctly read row.
- **Reason:** QA stated both limits in its report, and a reader should know what the passes rest on.

### Engineer tradeoffs accepted as built

- **We chose:** to keep the engineers' own choices below. No fix reversed them.
- **Backend stage 1:**
  - The printed summary is read by its own model call, which only transcribes the figures; all the R29 arithmetic is in code.
  - Each page is read by its own call, four at a time, with the whole PDF attached; code numbers the lines, and a page that returns nothing without the "no transactions" marker fails the read.
  - Card payments are left out of the category call (see the entry above).
  - The sign wins over the direction: a positive "credit" is made negative, and a negative "charge" becomes a credit.
  - Missed-line ids are `ml_p<page>_l<line>`; the contract's `ml_01` is read as an illustration.
  - The extraction module also exports `readPdfText`, `statementLinesFromText` and `countPdfPages`, which the extract route needs.
  - Review rows store their `vendor_key` and are never deleted, only marked posted or deleted; `audit_log.action` and `ledger_rows.source` have no check constraint, so a refinement can add values.
  - The database also refuses to delete a ledger row, to change its `statement_component` or statement line, or to un-void it.
  - A database function refuses by raising the contract's error code, and the route maps that code to the HTTP status.
  - The SDK agrees with the contract and adds one stop reason, `schema_enforcement_failed`, which counts as a failure; replies are validated with zod so a cut-off is reported by its stop reason; effort is medium.
  - The eval has extra files: `make-keys.js` writes the keys from a fixed seed and `key-check.js` validates them; keys hold category ids, C04 marks where a row splits, and C07 was rendered once with `pdftoppm`.
  - The `AGENTS.md` that Next 16 wrote at the root was deleted, and `next.config.js` turns that behaviour off.
  - An npm script, `check-audit-log`, was added beyond the contract's table.
- **Backend stage 2:**
  - jose verifies the sign-in token, because it handles ES256 keys from a remote key set in one call.
  - exceljs writes the .xlsx as a stream, because it streams and has no native parts; the CSV streams too, and nothing touches local disk.
  - In a Review edit, a rule choice is allowed when the category changes in that request, a choice is pending or one is already stored; `update_rule` with no category returns `400 invalid_category`.
  - `blocked_reasons` is computed in SQL by one rule, so a read and a post can't disagree.
  - Malformed values on the two edit endpoints return `400 invalid_row` (see the entry above).
  - Handlers that answer 405 check the token first (see the entry above).
  - `in_review` leaves out excluded rows (see the entry above).
  - Audit entries filtered to one row or statement are oldest first, and unfiltered they are newest first; sending both filters applies both.
  - The .xlsx opens with the Summary tab; a year export has tabs only for months with rows, a chosen month with no rows gets an empty tab, void rows are grey and struck through with "VOID." in Notes, and Notes shows the purpose and the note together.
  - An API or network failure during a read is saved as `reading_failed`; a stale attempt can't write, and two clicks can't both start a read.
  - `needs_card_answer` is false for a discarded statement.
  - Adding a row to a discarded statement returns `409 statement_not_ready`.
  - Post-all with an unknown statement returns `404 not_found`, and a ledger list with an unknown category returns `400 invalid_category`.
  - The seed runs the migrations first and leaves an existing demo user's password alone; retired demo emails carry the date and time in `APP_TIME_ZONE`.
  - Test users and retired demo accounts from the build stay in the shared Supabase project.
  - The final page count comes from parsing the PDF a second time, which is cheap.
- **Frontend:**
  - A route group `app/(site)/` with its own layout, which leaves the root layout untouched.
  - Plain CSS, not Tailwind, so no root config files.
  - Google sign-in uses Supabase's PKCE flow.
  - Review shows one statement at a time, with tabs, so the test ids stay unique.
  - Review lists the ready statements that still have queue rows or nothing posted.
  - Extra test ids beyond the stories' table.
  - Post turns on once a purpose is typed, and waits for edits that are still saving.
  - The text for a second add of a missed line: "This missed line has already been added."
  - A signed-in visitor to `/login` is sent to `/review`.
  - The ledger opens on the newest month, and Export defaults to the whole year.
  - The sign typed into a Review amount sets its direction.
- **Reason:** The operator reviewed each stage's list and sent back only what the fixes above changed.

### Known issues at hand-in

None of these is fixed in this build.

- **Ledger tabs can show another tab's rows.** `app/components/ledger/LedgerScreen.js` (lines 52 to 65) has no guard against a late reply from the tab clicked before. Clicked quickly, the earlier tab's rows can land under the newer tab, and stay there if that reply arrives last. It was found in the code and in a QA run, not reproduced by hand. No Must-have criterion fails.
- **The API stores a note of only spaces.** The page trims Notes (Fix K), but the server doesn't.
- **Noted at the second backend review:** the token check doesn't pin the issuer; the CSV has no guard against spreadsheet formulas (a deploy item); an amount too large for `numeric(12,2)` returns 500; and `npm run seed` also runs the migrations.
- **Noted at the frontend review:**
  - `/statements` (US-33) and "Flagged only" (US-34), both should-haves, aren't built.
  - Progress polling stops silently on a 401 or 404, and retries without a cutoff on repeated network errors.
  - The Category picker has a 22nd option, the placeholder.
  - Several blocked reasons are joined with "; " in the hover text.
  - With several statements in Review, the banner and the card question show only for the selected tab.
  - A statement with posted rows, an empty queue and leftover missed lines drops out of Review.
- **Noted at the QA review:** vendor cleanup matched 312 of 340 names, with no bar set for it (for example "Delta Air Lines" where the key says "Delta"); the dev server log shows a `MaxListenersExceededWarning`; and three retired demo accounts remain from the demo walks.

### Turned down, with reasons

- **A launch probe that identifies the app on port 3000.** The operator launches and tests by hand, and a wrong page is obvious at once.
- **Regenerating C07 on a clean machine.** `docs/eval-plan.md` deliberately allows generating the scanned case once and saying so in `evals/README.md`.
- **QA writing a second, independent scorer.** The control sits outside the model: the tutor reads the scorer and spot-checks answer-key rows against the PDFs after backend stage 1, the scorer is tested against three wrong inputs (S4), and the operator tests by hand.

## What we'd add next

Ranked by user value per hour of work:

1. **Editable categories (decided first revision).** The consultant can add, rename and hide categories, each still mapped to a Schedule C line. This is the most likely request once real statements meet a fixed list.
2. **Cash entry (proposed for the first revision).** Tips, vendors that don't take cards, and vendors that discount for cash leave real deductions outside the ledger. The database is already prepared for rows with no statement.
3. **Changing a card's finance-charge answer (proposed for the first revision).** It's small, and without it a wrong answer costs a click on every finance charge from that card, every month.
4. **Client on each row.** The earlier private prototype added a Client column in 2026 for expenses billed back to clients. The refinement adds an empty `client` column, which the refinement rules allow, plus a field in Review and the detail panel and a column in the exports.
5. **"Open in Google Sheets" button.** It creates a Sheet from the selected months in the consultant's own Drive, so they skip the download-then-upload step with the accountant.
6. **Year lock after filing.** Once a year is filed, its rows stop changing, which makes the file the accountant received permanent.
7. **A saved business purpose on the vendor rule.** Typing a purpose on every row gets tiresome for vendors that repeat. A vendor rule carries a default purpose, saved at posting. A Varies vendor carries none. For travel and meals, the last purpose is shown as a suggestion the user must accept or retype, never filled in as final. It changes what R5 means, so it needs its own rule number, a column on `vendor_rules`, changes to reading and posting, a contract change and new stories.
8. **A guard so a ledger tab ignores a late reply.** It fixes the first known issue above: rows from the tab clicked before can't land under the tab on screen.
