# QuickBucks

QuickBucks reads a credit card statement PDF, puts every transaction in a review queue, and posts the approved ones to a ledger a solo consultant can hand an accountant at tax time. It replaces QuickBooks for one job: capturing card expenses for a Schedule C, with a business purpose on every row and a record of every change.

This is my Assignment 2B for the Forward Deployed Engineering Bootcamp. A team of AI sub-agents built it from a written spec, using the Sprint Zero kit. I wrote the spec, attacked it on paper before the build, reviewed each build stage, and tested the result by hand.

**Demo video (90 seconds):** [watch it on Google Drive](https://drive.google.com/file/d/1_WT1wCRLpQl0eQvoXasQ_z9g3D_-er1a/view)

| | |
|---|---|
| Eval | **PASS** on nine synthetic statements: all 340 transactions matched on date, amount and direction |
| QA | No Must-have criterion failed. Three are untested |
| Ready to demo, by the kit's rule | **NO**, because of those three. [Why I accept that](#ready-to-demo-no) |
| Runs | Locally. Not deployed |

## What it does

1. **Upload.** Sign in and upload a statement PDF. Claude (`claude-sonnet-5-5`) reads every transaction: date, signed amount, vendor and a suggested Schedule C category.
2. **Check.** The app compares what it read with the statement's own printed totals, and with the text of each line. If the printed totals disagree, or neither check could run, no row from that statement can post until you fix the rows or confirm the import with a reason. A warning on a single line is shown but does not block posting on its own.
3. **Review.** Edit a vendor or category. Mark a row Personal or Transfer. Each row needs a business purpose before it can post.
4. **Remember.** Choosing a category for a vendor can save a rule. Later statements arrive with that category, marked RULE.
5. **Post.** Posted rows land in the ledger by month. A posted row is never deleted. Editing or voiding one needs a reason, and the change goes into an append-only audit log.
6. **Export.** Download an .xlsx with a Summary tab and a tab per month, or a year-to-date CSV. Both hold each row's current values. The source of each row and the history of its changes stay in the app.

## Eval result

The eval answers one question: when QuickBucks reads a statement, does it capture every transaction exactly, and does it categorize them well enough to trust? Each answer key was written first and its PDF drawn from the key, so the ground truth is exact. The plan is in [`docs/eval-plan.md`](docs/eval-plan.md) and the set is in [`evals/`](evals/).

| Measure | Bar | Result |
|---|---|---|
| Statements captured exactly (no missed row, no invented row) | all 9 | **9 of 9** |
| Category agreement | at least 90% | **327 of 327** |
| Rows from a saved vendor rule keep the rule's category | 100% | 11 of 11 |
| Card payments marked Transfer | 100% | 9 of 9, none wrong |
| Finance charges handled by each card's answer | 100% | 10 of 10 |
| Vendor name cleanup | no bar | 312 of 340 (91.8%) |
| Checks on the eval itself (no model call) | all | 40 of 40 |

Two full runs are logged in [`evals/runs.log`](evals/runs.log). Both passed.

**What this does not prove.** Generated PDFs are cleaner than real bank statements. A pass shows that the pipeline and its checks work, not that extraction is accurate on real statements. The category score needs the same care: code sets 19 of the 327 rows (8 finance charges and 11 rule hits), so the model judged 308, and the prompts use some of the eval's vendor names as examples.

## Ready to demo: NO

Sprint Zero derives "Ready to demo" from QA's evidence. Its rule gives NO while any acceptance criterion of a Must-have story is untested. QA ran twice. Nothing it exercised on a Must-have failed. Three criteria could not be exercised by an agent, so the result is NO.

I read the evidence for each and accepted them as untested on 2026-12-22. I did not edit the stories or the rule to turn the NO into a YES.

| Criterion | Why no agent could test it | Evidence I accepted |
|---|---|---|
| US-05: a model reply that is cut off or empty shows a clear failure | It can't be forced without changing code | `lib/extraction/model.js` rejects any reply that doesn't end normally. The failure then takes the same path QA did exercise with a PDF that isn't a statement |
| US-27: the seed script works on a fresh Supabase project | No fresh project existed | The reset script created a clean demo user on the existing project |
| US-29: every answer key was written before its PDF | It is a fact about how the work was done | `evals/make-keys.js` writes each key from a fixed seed and reads no PDF |

Two results in the second QA pass rest on a stand-in, and the reports say so. "A row with no category can't post" was tested on a row inserted with no category; no test ran the code that turns an off-list model suggestion into an empty category. "A missed line can be added back by hand" was tested by deleting a correctly read row; the model did not miss it.

## How it was built

| Step | What happened |
|---|---|
| Spec | 37 numbered requirements, 36 user stories (33 Must-have), an API contract, and an eval plan with pass bars, all written before any code |
| Wargame | I simulated the build move by move on paper: what could fail at each step, and what the agents would do about it. See [`wargames/`](wargames/) |
| Red-team | A second model attacked the spec and the battle plan. It returned 57 findings and a verdict of REWORK. Every finding was amended, rebutted with a reason or deferred before the build started |
| Build | Three stages (two backend, one frontend), each built by a sub-agent on the first attempt. I had each stage audited and read the key functions myself. Eleven fixes went back, eight from those reviews and three from the hand test |
| Hand test | I used the app as a user. That found three defects the audits had missed, each fixed the same day. In each one the code matched the spec, and the spec did not match how a person uses the screen |
| QA | A QA agent tested the acceptance criteria in two passes, all but the three listed above: 164 of 165 API tests, a browser walk of sign-up, login, logout, the protected pages and the core loop, and the eval |

One example of what the red-team caught: a scanned statement with no printed summary had no backstop, so wrong rows could have posted unchecked. The spec now blocks posting from any import that nothing could verify.

Every decision made along the way, including the ones made during the build and at QA, is in [`docs/decisions.md`](docs/decisions.md).

## What is in this repo

| Path | What it is |
|---|---|
| `docs/` | The six spec documents from the run (scope, reference brief, PRD, decisions, user stories, API contract), plus the eval plan |
| `wargames/` | The battle plan, the assumptions ledger, the red-team's findings and what was done with each |
| `evals/` | Nine synthetic statements with answer keys, the scorer, and the log of full runs |
| `app/`, `lib/` | The Next.js app and the extraction code |
| `migrations/` | The Postgres schema, including the append-only audit log |
| `tests/` | QA's API and browser tests |
| `qa/` | QA's two reports, as the QA agent wrote them |
| `scripts/` | Migrate, seed, reset the demo user, and check the audit log's protections |

No real card data is anywhere in this repo. Every issuer and card number is made up.

## Run it locally

You need Node 22 or later, a Supabase project and an Anthropic API key.

```bash
npm install
cp .env.example .env      # then fill in the eight values
npm run check-env         # confirms every value is present
npm run migrate           # creates the schema
npm run seed              # creates the demo user
npm run dev               # http://localhost:3000
```

Sign in as `demo@example.com` with the password you set in `DEMO_USER_PASSWORD`, then upload `evals/cases/C09/statement.pdf`.

Seeding a brand-new Supabase project is one of the three untested criteria above. If it fails for you, that is the place to look.

`npm run eval` runs the full eval. It calls the model and stops after ten logged runs.

The app and `npm test` need nothing more. QA's three browser scripts (`tests/demo-walk.mjs`, `tests/pass2-seeded.mjs`, `tests/pass2-uploads.mjs`) also need Playwright and its Chromium browser, which are not in `package.json`: `npm install --no-save playwright`, then `npx playwright install chromium`.

## Known issues

- **Ledger tabs can show another tab's rows.** If you click two month tabs quickly, a late reply from the first can land under the second. Found in the code and in one QA run; not fixed.
- **The line check can pass a wrong amount or date.** If the model misreads an amount or a date on a row that sits in the right place on the page, the line check still pairs the row with its line and reports no problem. A wrong amount is then caught only by the printed totals, and two errors that cancel out would not move them. A wrong date is not caught at all. Found by reading `checkLines` in `lib/extraction/checks.js` after QA; not reproduced by a test; not fixed.
- **The API stores a note made only of spaces.** The page trims it; the server does not. This is the one failing API test.
- **Two Should-have stories are not built:** a page listing imported statements, and a "Flagged only" filter.
- **Vendor cleanup is 91.8%,** with no bar set. Example: "Delta Air Lines" where the key says "Delta".
- **Not hardened for deployment.** The CSV export has no guard against spreadsheet formulas, and the sign-in check does not pin the token's issuer.

The full list is under "Known issues at hand-in" in [`docs/decisions.md`](docs/decisions.md). What I would add next is at the end of the same file.

## Credits and licence

Built with the Sprint Zero kit from the FDE Bootcamp, by Yousuf Alvi (MIT), in the [`refinement-workflow` fork by Matteo Pilotto](https://github.com/matteopilotto/sprint-zero/tree/refinement-workflow). The kit itself is not in this repo. The product idea follows QuickBooks Solopreneur and an earlier private prototype of my own.

QuickBucks is released under the MIT licence. See [`LICENSE`](LICENSE).
