# QuickBucks gold eval

This folder answers one question: when QuickBucks reads a statement, does it capture every transaction exactly, and does it categorize them well enough to trust? The full plan is `docs/eval-plan.md`.

## What is here

| File | What it is |
|------|------------|
| `cases/C01` to `cases/C09` | One folder per case: `key.json` (the answer key), `rules.json` (vendor rules saved before the case runs), `card.json` (the card's finance-charge answer) and `statement.pdf` (drawn from the key) |
| `make-keys.js` | Writes every `key.json`, `rules.json` and `card.json` from a fixed seed. The key always comes first |
| `generate.js` | Draws each `statement.pdf` from its `key.json`, after checking every key adds up |
| `key-check.js` | The check `generate.js` and `run.js` both use: a key's rows must reproduce its printed summary, balance equation and section subtotals to the cent |
| `run.js` | Runs the app's own extraction code on every case and prints the scorecard |
| `categories.json` | The 21 categories, the same list as `lib/categories.js` (`run.js` confirms they match) |
| `runs.log` | One line per full run: when, who, model, elapsed time, request count, exit code |

Nobody, human or model, reads a PDF to make a key. The keys are written by `make-keys.js`, and the PDFs are drawn from them. All issuers and card numbers are made up. Merchant names are real businesses, because categorizing them is part of the test.

In each `key.json`, `category` is a list of acceptable category ids (from `categories.json`), or null for an excluded row. One extra row field, `split_across_page_break`, tells the generator to draw C04's split transaction across the page break.

## The cases

| ID | What it tests | Layout | Rows | Pages | Card |
|----|---------------|--------|------|-------|------|
| C01 | A short, clean statement | A | 8 | 1 | 4821, yes |
| C02 | About 60 rows | B | 60 | 3 | 3390, yes |
| C03 | A long statement (R30) | A | 160 | 6 | 4821, yes |
| C04 | One transaction split across a page break (L31) | A | 25 | 2 | 4821, yes |
| C05 | A payment, a refund, a late fee, interest and a fee reversal (the plan's worked total) | B | 21 | 1 | 3390, yes |
| C06 | Saved rules: hits, a rule that differs from the model (Notion as Office expense), Google Ads and Google Cloud, two Amazon Marketplace rows from a Varies vendor | A | 24 | 2 | 4821, yes |
| C07 | A scanned PDF with no text layer (R31 can't run) | B | 15 | 1 | 3390, yes |
| C08 | No printed summary; a low-volume card answered no, with interest and an annual fee | A | 12 | 1 | 7730, no |
| C09 | The seed statement: Lichen Card Services, card 4821, November 2026 | A | 15 | 1 | 4821, yes |

Layout A prints one list in date order, the date first, credits with a leading minus, and a summary with the count, the two totals and the balance equation. Layout B prints three sections with subtotals, the description first, a transaction date and a posting date, and credits with a trailing "CR".

## Making the statements

```bash
node evals/make-keys.js     # writes the keys, rules and card answers
node evals/generate.js      # checks every key, then draws every statement.pdf
```

`generate.js` refuses to draw anything if any key fails its check: it names the key and the figure, writes no PDF for any case, and exits with code 1.

**C07, the scanned case.** Its page is drawn as text, rendered to an image with `pdftoppm` (part of poppler, `brew install poppler`), and only the image is kept, so the PDF has no text a reader can pull out. If `pdftoppm` isn't installed, `generate.js` keeps the C07 PDF already on disk. The C07 PDF here was generated once, on 2026-12-21, with `pdftoppm` at 150 dpi in greyscale.

## Running the eval

```bash
npm run eval                          # a full run: all nine cases, calls the model
node evals/run.js --checks-only       # the checks of the checks only: no model, free, not counted
node evals/run.js --case C04,C06      # named cases only, for development: not a verdict, not counted
```

`npm run eval` runs `node --env-file=.env evals/run.js`, so it gets `ANTHROPIC_API_KEY` without anything reading `.env`. A full run takes a few minutes. Add `--by <name>` to record who started it.

The scorecard prints one line per case, then the totals, the bars and an overall PASS or FAIL, then the rows behind every failure, and last the elapsed time, the number of model requests and the exit code. Exit codes: 0 PASS, 1 FAIL, 2 the run couldn't start or finish, 3 the run limit.

**Capture (hard gate).** Every row's date, signed amount and direction must match the key, with no missed and no invented rows, on every case.

**Judgment.** Category agreement of at least 90% over the rows the key leaves non-excluded; every C06 rule-hit row carries its rule's category marked RULE, and both Varies rows come back MODEL and were in the category call; Transfer marking 100%, with no wrong Transfer marks; finance-charge handling 100%. Personal marking and vendor cleanup are reported with no bar.

**Checks of the checks** (no model): every key adds up; `categories.json` matches the app; `vendorKey` behaves; on a correct extraction R29 and R31 pass on every case, R31 reports "couldn't run" on C07 and R29 reports "no summary" on C08; with one C01 row deleted, R29 and R31 both flag it; with a made-up row added, R31 flags it as possibly invented; the unverified-import test; and the scorer itself must FAIL, with a non-zero exit, on three wrong inputs (a refund marked Transfer, a rule hit marked MODEL, a finance charge with its label removed).

## The run limit

Every full run appends a line to `runs.log`, whoever starts it, and an interrupted run's line still counts. At 10 lines, a full run makes no model call, prints "10 full eval runs used. Stop and ask the operator." and exits with code 3. Only the operator clears it, by typing `--operator-approved` himself. No agent passes that flag. `--checks-only` and `--case` runs are not full runs and add no line. The repeat rule for a failing run is in `docs/eval-plan.md`, "Running it".

## What a pass proves

Generated PDFs are cleaner than real bank statements. A pass proves the pipeline and its checks work, not that extraction is accurate on real statements.
