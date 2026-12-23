_QA agent's report, as written. Local paths shortened for publication._

QA complete. Report follows.

All seven criteria: pass. There were 3 paid uploads, no fixes, and no full eval run. Browser path: Playwright scripts (headless Chromium) against `npm run dev` on port 3000. No browser MCP was used.

## Pass 2 results

**1. US-03 c2, a new tab stays signed in: pass** (`tests/pass2-seeded.mjs`, run 3)
Signed in through the real /login form. Checked twice: with the first tab still open, and with every tab closed first, as the criterion is worded.
- `PASS  US-03 c2: /ledger in a second tab, first tab still open: ledger shows, never /login  -- observed: urls ["/ledger","/ledger"]; 2 ledger rows on the open tab`
- `PASS  US-03 c2: every tab closed, then /ledger in a new one: ledger shows, never /login  -- observed: urls ["/ledger","/ledger"]; heading "Ledger"`

`urls` lists every address the tab visited.

**2. US-14 c7, Update rule on a "Vendor varies" vendor: pass** (`tests/pass2-uploads.mjs`, run 1)
Shared vendor: Starbucks, in C01, C06 and C08. Every action was done in the browser: uploads, category picks, and the Vendor varies and Update rule clicks. The API was used only to wait for reads, find row ids and read `/api/vendor-rules`.
- C01: `PASS  US-14 c7 setup (browser): clicked "Vendor varies" on C01's Starbucks row; the vendor is Varies  -- observed: [{"vendor":"Starbucks","category_id":null,"varies":true}]`
- C06, on arrival: `PASS  US-14 c7: C06's Starbucks row arrives MODEL, so the vendor is still Varies  -- observed: {"vendor":"Starbucks","category":"deductible_meals","source":"MODEL"}`
- C06, after the click: `PASS  US-14 c7 (browser): clicked "Update rule"; the row shows RULE and the vendor has a rule again  -- observed: {"vendor":"Starbucks","category":"office_expense","source":"RULE"} rules [{"vendor":"Starbucks","category_id":"office_expense","varies":false}]`
- C08: `PASS  US-14 c7: C08's Starbucks row arrives with that category, marked RULE  -- observed: {"vendor":"Starbucks","category":"office_expense","source":"RULE"}`

I picked `office_expense` because Claude had suggested `deductible_meals`, so the C08 result can't be Claude's own suggestion.

**3. US-16 c3, post a missed-line row and open its Source: pass** (`tests/pass2-uploads.mjs`, run 1)
How the missed line came about: C01 was read correctly, then I deleted the Uber row in the browser. It was not a real model miss. Add row, the purpose, the category (Travel), Post and opening the ledger row were all done in the browser.
- `PASS  US-16 c3: deleting the read Uber row brings up one Missed line  -- observed: Missed line 01/15 UBER *TRIP HELP.UBER.COM CA 47.65 page 1 Add row`
- `PASS  US-16 c3: the row added by hand posts from the browser  -- observed: post 201, new row id differs from the deleted one: true`
- `PASS  US-16 c3: Source shows the statement  -- observed: Source | Card | ending 4821 | Statement period | 2026-01-01 to 2026-01-31 | File | statement.pdf | Line | Page 1, line 5: 01/15 UBER *TRIP HELP.UBER.COM CA 47.65 (added by hand) | Amount at posting | 47.65 | Open statement`
- Page 1, line 5 matches C01's key.json, and a separate check for "added by hand" also passed.

**4. US-25 c5, an edited download changes nothing: pass** (`tests/pass2-seeded.mjs`, run 3)
Seeded ledger of 3 rows. The whole-year .xlsx was downloaded through the Export panel, edited on disk and reread.
- `PASS  US-25 c5 setup: the recorded Year tab shows every ledger row and the API total  -- observed: 3 rows; screen "Total 159.49", API 159.49`
- `PASS  US-25 c5: the downloaded file really changed  -- observed: QuickBucks_2026-01_to_2026-12_exported_2026-12-23.xlsx 2026-11!D2: 59.99 -> 9999.99; sha256 d552b49dd3b9fda5 -> 79068fcd6233991d`
- `PASS  US-25 c5: after a reload, screen equal the recorded ones  -- observed: 4 tabs; Year Total 159.49; 9999.99 shown: false`
- The API rows, the API summary and the stored database rows also equal the recorded ones (three more PASS lines).

This check failed once, in run 2, because of a timing bug in my script. See Script runs.

**5. US-29 c3, generate.js rejects a bad key: pass** (`tests/pass2-generate-bad-key.mjs`, run 1)
Real copies of package.json, evals/generate.js, evals/key-check.js, lib/categories.js and case C01. Only node_modules was a symlink. statement.pdf was deleted before each run.
- `PASS  the copied generate.js is byte-identical to the original  -- observed: 57b623a64bac27c0 = 57b623a64bac27c0`
- Control: `C01: statement.pdf written (8 rows, layout A)`, exit 0
- Bad key (page 1 line 5, 47.65 -> 57.65), exit 1:
  ```
  REFUSED: C01 key: total_charges: printed 648.10, rows give 658.10
  REFUSED: C01 key: purchases: printed 648.10, rows give 658.10
  REFUSED: C01 key: new_balance (balance equation): printed 648.10, rows give 658.10
  No PDF was written. Fix the key(s) above and run again.
  ```
- `PASS  bad key: writes no PDF  -- observed: 0 PDFs under the temp evals/`
- `PASS  every file under the real evals/cases/ is unchanged  -- observed: 37 files, checksums before = after: true` (SHA-256 of all 37 files, including a .DS_Store)

**6. US-06 c5, a row with no category: pass** (`tests/pass2-seeded.mjs`, run 3)
The row was SEEDED directly in the database, on a `ready` statement, with `category_id` null and `category_source` null, which is what the app stores in that case. **The step that turns an off-list suggestion into an empty category (`lib/extraction/index.js:117-121`) was not exercised by any test.**
- `PASS  US-06 c5: Category is empty  -- observed: {"category":"","shown":"Choose a category","source":""}`
- `PASS  US-06 c5: Source is empty  -- observed: ""`
- Control: a row with a category on the same screen showed its category and MODEL.

**7. US-07 c2, that row can't post: pass** (`tests/pass2-seeded.mjs`, run 3)
Same SEEDED row, with the same limit: **`lib/extraction/index.js:117-121` was not exercised by any test**, so the "model suggests an off-list category" trigger itself is unproven.
- `PASS  US-07 c2: with a business purpose typed, Post is disabled for the category alone  -- observed: {"purpose":"Printed proposals for a client pitch","disabled":true,"title":"Choose a category to post"}`
- `PASS  US-07 c2: the API refuses the post  -- observed: 422 {"error":"not_ready","message":"This row can't post yet.","blocked_reasons":["no_category"]}`
- `PASS  US-07 c2: nothing reached the ledger  -- observed: 0 ledger rows`
- `PASS  US-07 c2: after a category is chosen, Post is enabled  -- observed: category advertising, enabled true`
- `PASS  US-07 c2: the row posts and leaves Review  -- observed: post 201; ledger row ["Harbor Print Shop",84.5,"advertising"]`

## Statement uploads

| # | Case PDF | qa-test user | Criterion | Outcome |
|---|---|---|---|---|
| 1 | evals/cases/C01/statement.pdf | qa-test-p2upload-1798045048476-80e079@example.com | US-14 c7 (mark Varies) and US-16 c3 | upload 201, extract 200, ready; summary match, lines pass |
| 2 | evals/cases/C06/statement.pdf | same user | US-14 c7 (Update rule on a later row) | upload 201, extract 200, ready; summary match, lines pass |
| 3 | evals/cases/C08/statement.pdf | same user | US-14 c7 (next statement arrives RULE) | upload 201, extract 200, ready; no_summary (expected for C08), lines pass |

**Total: 3 attempts, 3 read.** None failed, were retried or were refused.

Seeded statements (database inserts, not uploads, no model call), all named `pass2_seeded_statement.pdf`:
- Run 1: the statement was inserted, then the script stopped at the row insert. I expect it has no rows, but did not check.
- Run 2: 47d6ae76-2f80-47ae-9ff0-e20f8c58e982, 3 rows.
- Run 3: 644a5237-5912-40e3-92bc-a0cd71abd18f, 3 rows.

## Test users
Created in this pass and still in the shared Supabase project:
- qa-test-p2seed-1798045003752-50bc95@example.com (run 1)
- qa-test-p2seed-1798045010490-828c99@example.com (run 2)
- qa-test-p2seed-1798045038798-012c8e@example.com (run 3)
- qa-test-p2upload-1798045048476-80e079@example.com

They were made through the admin API, as `tests/helpers.js` does. Their random passwords stayed in memory and were never printed.

## Script runs

| Script | Run | Exit | What happened, and what changed before the next run |
|---|---|---|---|
| pass2-generate-bad-key.mjs | 1 | 0 | All PASS |
| pass2-seeded.mjs | 1 | 1 | Stopped while seeding, before any check: `column review_rows.statement_line_no does not exist`. My script ordered by a column missing from its select. I added it. |
| pass2-seeded.mjs | 2 | 1 | One FAIL: `US-25 c5: after a reload, screen equal the recorded ones -- observed: 4 tabs; Year Total 144.49`. All other checks passed. My script read each tab's table before that tab's fetch finished: it recorded 15.00 for Year (October's total) before the reload and 144.49 (November's) after. The API and stored rows were equal. I made it wait for each tab's own response and rows, and added the setup check that the recorded screen equals the API total. The equality assertion did not change. |
| pass2-seeded.mjs | 3 | 0 | All PASS |
| pass2-uploads.mjs | 1 | 0 | All PASS |

## Mismatches found
None.

## Fixes applied
None to the app. The only edits were to my own test script, as listed above.

## Files
Added under `tests/`:
- tests/pass2-checks.mjs (PASS/FAIL printer)
- tests/pass2-helpers.mjs (qa-test user and UI sign-in)
- tests/pass2-seeded.mjs
- tests/pass2-uploads.mjs (makes 3 paid uploads each time it runs)
- tests/pass2-generate-bad-key.mjs

None is named `*.test.js`, so `npm test` won't run them.

Side effects: the dev server wrote to `.next/`. The Supabase project holds the users above and their statements, rows and 3 stored PDFs. I did not sign in as demo@example.com, run seed, reset-demo or migrate, or open `.env`.

## Closing checks
- `evals/runs.log`: 2 lines. `eval_runs_used` is still 2; I did not edit `.sprint-zero/status.json`.
- `git diff --cached --stat`: empty output. `git status --short` shows the same 8 modified files as at the start. No git writes.
- Port 3000: free before the start and free now.
- PIDs stopped, all from the one dev server I started: 42518 (npm run dev), 42538 (next dev), 42539 (next-server).
- Temp folders left behind:
  - <temp folder> (generate.js copy, with the bad key.json)
  - <temp folder> (edited .xlsx from run 2)
  - <temp folder> (edited .xlsx from run 3)
  - The dev server log and PID file are at <temp folder> and <temp folder>.
