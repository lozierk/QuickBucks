# Eval plan — QuickBucks extraction

This plan defines the gold eval set required by R33 in `docs/scope.md`. The backend engineer builds everything in `evals/` from this plan. QA runs the eval and puts the scorecard in its report. Passing it is item 2 of the Definition of done.

The eval answers one question: when QuickBucks reads a statement, does it capture every transaction exactly, and does it categorize them well enough to trust?

## Ground rule: the key comes first

Every case starts as an answer key written by hand or by a script. The statement PDF is then generated from that key. Nobody, human or model, ever reads a PDF to produce its key. That makes the ground truth exact.

All statements are fictional. Use made-up issuer names and card numbers, never a real bank's name, logo or layout, and never real card data (R28). Merchant names may be real businesses, such as Zoom or United Airlines, because categorizing them is part of the test.

## What goes in `evals/`

```
evals/
├── README.md          how to generate and run, in plain words
├── categories.json    the 21 categories from R35, the same list the app uses
├── generate.js        builds each case's statement.pdf from its key.json
├── run.js             runs extraction on every case and prints the scorecard
└── cases/
    └── <case-id>/
        ├── key.json        the answer key
        ├── rules.json      vendor rules saved before this case runs (may be empty); a vendor may be marked "varies": true instead of having a category (R10)
        ├── card.json       the card's saved finance-charge answer (R36): yes or no
        └── statement.pdf   generated from key.json, committed
```

During this build nothing under `evals/` is committed to `sprint-zero-kurt`, which ignores the folder (ledger L3). "Committed" here and below means kept on disk beside its key, and committed when the app moves to its own repo. `run.js` also appends to `evals/runs.log` (see "Running it").

`run.js` must call the same extraction code the upload endpoint uses: the same module, the same prompt and the same R29–R31 checks. A copy of that code doesn't count. If the eval runs different code from the app, it proves nothing about the app. The vendor comparison uses the app's one `vendorKey` function from `lib/` (L16), imported, not rewritten.

The eval reads no database and writes none. It runs the extraction code directly, with each case's `rules.json` standing in for saved rules and its `card.json` standing in for the card's saved finance-charge answer, so it never touches the Supabase project.

## Answer key format

Each `key.json` has two parts.

The **statement** part covers the layout used (A or B), the issuer's name, the card's last four digits, the start and end dates of the period, and the printed summary: previous balance, payments, other credits, purchases, fees, interest and new balance. It also records whether the statement prints a transaction count, and if so what the count is. Any field the statement doesn't print is null, and the PDF must leave it out too.

The **rows** part has one entry per transaction, in statement order:

| Field | Meaning |
|-------|---------|
| `page`, `line` | Where the row appears in the PDF. `line` is the nth transaction on its page, starting at 1. A transaction split across a page break carries the page where it starts (L31) |
| `component` | The row's statement component: `purchase`, `payment`, `credit`, `fee` or `interest` (decision D4). It decides which printed figures the row counts in. See "What each printed figure includes" |
| `date` | Transaction date, `YYYY-MM-DD` |
| `raw_description` | The text exactly as printed |
| `amount` | Signed number: charges positive, credits negative (R34) |
| `direction` | `charge` or `credit` |
| `vendor` | The cleaned vendor name we expect |
| `category` | A list of one or more acceptable categories from `categories.json`, or null for an excluded row. List several only for an honestly ambiguous merchant, such as Amazon (`["Office expense", "Supplies"]`) |
| `exclusion` | null, `transfer` or `personal`. Gas and car repairs are `personal` (R35). Finance charges on a card answered no are `personal` (R36) |
| `finance_charge` | True for interest and card fees (R36) |
| `rule_hit` | True if `rules.json` holds a rule with a category for this vendor. False for a vendor marked Varies |

A finance-charge row's `category` follows the case's card answer. On a card answered yes, it has exactly one acceptable category: Interest: other for interest, Bank and card fees for fees. On a card answered no, `category` is null and `exclusion` is `personal`.

Every case's card is answered yes unless the case table says otherwise.

The generator checks every key before it renders anything. The rows must reproduce the printed summary, the balance equation and any section subtotals to the cent, using the conventions in "What each printed figure includes". A key that fails this check is refused: `generate.js` names the key and the figure, writes no PDF for any case, leaves the existing PDFs as they are, and exits with a non-zero code (S7).

### What each printed figure includes

The generator and the R29 check both work from each row's `component`, never from its `exclusion` and never from a later edit. One rule holds for both layouts: charges are positive and credits are negative (R34), and printed totals follow the same signs.

| Printed figure | Components it includes | Sign |
|----------------|------------------------|------|
| Transaction count | Every row: `purchase`, `payment`, `credit`, `fee`, `interest` | A count |
| Total charges | Every row with a positive amount, whatever its component | Positive |
| Total credits | Every row with a negative amount, whatever its component | Negative |
| Payments | `payment` rows | Negative |
| Other credits | `credit` rows | Negative |
| Purchases | `purchase` rows | Positive |
| Fees | `fee` rows, reversals included, net | Either |
| Interest | `interest` rows, reversals included, net | Either |
| New balance | Previous balance + purchases + fees + interest + payments + other credits | Either |

Section boundaries:

- **Layout A** prints one list in date order with no sections and no section subtotals. It prints the transaction count, total charges and total credits, and the balance equation.
- **Layout B** prints three sections in this order, each with a subtotal: "Payments and credits" (`payment` and `credit` rows), "Purchases" (`purchase` rows), and "Fees and interest" (`fee` and `interest` rows, reversals included). A section subtotal is the sum of its rows' signed amounts. Layout B prints the balance equation and the section subtotals. It prints the count and the two totals only where the case's key says so.

A worked total, for C05 (layout B, 21 rows). The amounts are fixed here so the key can be checked by hand: previous balance 1,250.00; one payment of -1,250.00; one refund (`credit`) of -84.20; 16 purchases that sum to 1,930.45; one late fee of 39.00; one interest charge of 21.37; one fee reversal (`fee`, negative) of -39.00. Then: transaction count 21. Total charges 1,930.45 + 39.00 + 21.37 = 1,990.82. Total credits -1,250.00 - 84.20 - 39.00 = -1,373.20. Section subtotals: payments and credits -1,334.20; purchases 1,930.45; fees and interest 39.00 + 21.37 - 39.00 = 21.37. New balance 1,250.00 + 1,930.45 + 21.37 - 1,334.20 = 1,867.62. Total charges plus total credits (617.62) equals the change in balance (1,867.62 - 1,250.00), which is the cross-check that the two ways of adding agree.

A statement that prints only some figures (a partial summary) is checked on the figures it prints. C08 prints none.

## Cases

| ID | What it tests | Layout | Rows | Pages |
|----|---------------|--------|------|-------|
| C01 | A short, clean statement | A | 8 | 1 |
| C02 | Around v1's limit of roughly 60 rows | B | 60 | 3 |
| C03 | A long statement (R30) | A | 160 | 6+ |
| C04 | One transaction split across a page break | A | 25 | 2 |
| C05 | A card payment, a refund, a fee, an interest charge (Interest: other, line 16b), and a reversal of the fee (a negative amount whose statement component is `fee`; a finance charge, R36) | B | 21 | 1 |
| C06 | Saved rules: about half the vendors have a rule, and one rule's category differs from what the model would choose (R9). One Google Ads row and one Google Cloud row, with different saved rules (R37). Two Amazon Marketplace rows, whose vendor is marked Varies in `rules.json` (R10), each listing its acceptable categories | A | 24 | 2 |
| C07 | A scanned PDF with no text layer (R31) | B | 15 | 1 |
| C08 | No printed summary (R29's "no summary" message). Its card is a low-volume card, answered no (R36), and the statement includes an interest charge and an annual fee | A | 12 | 1 |
| C09 | The seed statement (R28): the same PDF the seed script loads, so the demo statement is tested, not assumed | A | 15 | 1 |

The seed script loads `evals/cases/C09/statement.pdf`. It doesn't keep a copy of its own, so the demo always runs on the statement the eval passed. C09 also includes one gas charge, so the demo shows a row pre-marked Personal, and one interest charge on a card answered yes, so the demo shows the R36 yes path.

C09's contents are fixed (L22, L23): the made-up issuer "Lichen Card Services", card ending 4821, the statement period November 2026, and exactly 15 rows on 1 page. The 15 rows are charges from Zoom, Adobe, Delta, Marriott, a coworking space, AWS and LinkedIn, plus one gas charge, one interest charge and one card payment. No other case uses card 4821 with November 2026.

Layouts A and B must differ in ways that trip a parser. For example, A uses one column with the date first, while B groups rows into sections (payments and credits, then purchases, then fees) with section subtotals and puts the date in another position.

C07 must contain no text the PDF text reader can pull out. The generator may render the page to an image and embed only the image. If that needs a dependency that is hard to install, generate C07 once, commit the PDF, and say so in `evals/README.md`.

## Scoring

**Matching.** Extracted rows are matched to key rows one to one on date, signed amount and direction. Page and line break ties, so two identical $9.99 charges on the same day count as two rows, not one.

**Capture tier (hard gate).** A case passes only if every key row has a match and every extracted row has a match. One missed row or one invented row fails the case. The eval fails if any case fails capture.

**Judgment tier (bars from R33).**
- *Category agreement:* the share of non-excluded rows, across all cases, where the suggested category is one of the key's acceptable categories. The bar is at least 90%. A rule-hit row has exactly one acceptable category. In C06, it must carry the rule's category, marked RULE. This includes the Google Ads and Google Cloud rows, which must each come back as their own vendor with their own rule's category (R37). A row whose vendor is marked Varies must come back marked MODEL, never RULE (R10). Every one of these rows must be right, and they also count toward the 90%. The category call covers every non-finance row whose vendor has no category rule, Varies vendors included (decision D1), so C06's two Amazon Marketplace rows are in that call. `run.js` confirms it from the module's `category_request` list (the contract's "Extraction module") and fails C06 if either row is missing from it. The eval reads no database and can't post, so "posting a Varies vendor's row saves no rule" is a QA test: QA posts one and confirms `GET /api/vendor-rules` is unchanged.
- *Transfer marking:* the share of rows whose `exclusion` is `transfer` that the app pre-marks as Transfer. The bar is 100%.
- *Finance-charge handling (R36):* every finance-charge row on a card answered yes must carry its one category, marked RULE, and every one on a card answered no must arrive uncategorized and pre-marked Personal. Every one of them must be right. The yes rows also count toward the 90%; the no rows are excluded, so they don't.
- *Personal marking:* the share of rows whose `exclusion` is `personal` that the app pre-marks as Personal. This is reported, with no bar.
- *Vendor cleanup:* the share of rows whose vendor matches the key, after ignoring case and punctuation. This is reported, with no bar.

**Denominators come from the key (S4).** Every share above is counted over key rows: the rows the key marks `transfer`, the rows the key marks as finance charges, the rows the key leaves non-excluded. A predicted value never decides whether a row is counted. A key row the extraction marked wrongly stays in its denominator and counts as wrong. A row the extraction marked Transfer that the key doesn't is reported on its own line as a wrong Transfer mark (an R6 error) and fails the Transfer bar, even when every key Transfer row was found.

**Checks of the checks.** These run without the model, so they are free and give the same result every time. For C01, `run.js` takes the correct key rows as if they had been extracted. It deletes one row and confirms that R29 and R31 both flag it as missed. It then adds a made-up row and confirms that R31 flags it as possibly invented. The eval also confirms three more things:
- R31 reports "couldn't run" on C07.
- R29 reports "no summary" on C08.
- On every other case, R29 and R31 pass on a correct extraction.

Three wrong inputs test the scorer itself (S4). Each starts from a case's correct key rows, changes one thing, and is scored alone. Each must make the scorer report FAIL and exit with a non-zero code by itself:
- C05's correctly captured refund, marked Transfer.
- One C06 rule-hit row, with its source changed from RULE to MODEL.
- One C05 finance charge, with its finance-charge label removed.

One unit test covers the unverified import (decision D3, the note under R30): with the summary status forced to `no_summary` and the line status forced to `could_not_run`, the checks module reports the import as unverified and blocking. With either status alone, it does not. No case in the set is both, so the set stays at nine cases.

A failed check of the checks fails the eval. `node evals/run.js --checks-only` runs this section alone, without the model, and doesn't count as a full run.

## Scorecard

`run.js` prints one line per case: capture pass or fail, missed rows, invented rows, category agreement, transfer marking, finance-charge handling, vendor cleanup, and the R29 and R31 results. After the cases it prints the totals, the two bars and an overall PASS or FAIL. It exits with a non-zero code on FAIL, so a script can catch the failure. For each failure it lists the rows involved, so a person can see what went wrong.

The last lines of the scorecard are the elapsed time, the number of model requests made, and the exit code (T6). A run that was cut short prints none of them, so an interrupted run can't be mistaken for a failing one. Exit codes: 0 for PASS, 1 for FAIL, 2 for a run that couldn't start or finish (a missing key, an API error after retries), 3 for the run limit below.

## Running it

`run.js` calls the Anthropic API, so it needs the same API key as the app. The nine cases hold about 17 pages. Because the whole PDF is attached to each piece of a long statement (L11), the pages sent are more than the pages read; the cost is still small. Model output can change from run to run, so QA runs the eval once. The capture tier and the exact bars (Transfer marking, finance-charge handling and the named C06 rows) get no reruns: a miss on any run is a failure, fixed in code and followed by two clean full runs in a row. If category agreement lands from 87% to 93%, QA runs the eval twice more and reports all three scores; it passes if at least two of the three reach 90%. A miss on an exact bar during those runs fails the eval at once. The build stops and asks the operator after 10 full runs.

"Clean" after a fix means both runs pass every exact bar and reach 90% category agreement, with no further repeats. Every full run counts toward the 10, whoever starts it; the count is kept in one place the command and QA both read.

That one place is `evals/runs.log`. A full run is one that calls the model on all nine cases. `run.js` appends a line when a full run starts (the time and who started it, from an optional `--by` argument) and completes the line when it ends (elapsed time, request count, exit code). A line with no ending is an interrupted run, and it counts. Before a full run starts, `run.js` counts the lines: at 10 or more it makes no model call, prints "10 full eval runs used. Stop and ask the operator.", and exits with code 3. Only the operator clears the limit, by passing `--operator-approved`. No agent passes `--operator-approved`, for any reason, including a retry after a fix. The operator types it himself, in his own terminal. A run started with it still adds its line to `evals/runs.log`. The `/sprint-zero` command copies the count into `.sprint-zero/status.json` as `eval_runs_used`.

`run.js` is started as `node --env-file=.env evals/run.js` (`npm run eval`), so it gets the API key without anything reading `.env` (note N1). A full run takes minutes: start it with a long timeout, or in the background writing to a file, and read the exit code line before reading anything else.

## Not in this plan

Your real Chase statements stay out of the repo and out of this eval. If you want a private set of real statements, that is a separate step, run only on your machine, and it is not part of this plan.

## When it runs

The eval is a regression gate. It runs in the baseline build, and it reruns, without anyone asking, after any refinement that changes the extraction code, the extraction prompt or the model ID.

## What a pass proves

Generated PDFs are cleaner than real bank statements. A pass proves that the pipeline and its checks work, not that extraction is accurate on real statements. The honest next step is the private set of real statements described above.
