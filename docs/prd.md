# QuickBucks — PRD

_Built with Sprint Zero. Reference: QuickBooks Solopreneur (Intuit), with an earlier private prototype (QuickBucks v1) as the code reference. Level: MVP._

Source of truth for scope: `docs/scope.md`, including its Requirements (R1–R37) and its Definition of done. `docs/eval-plan.md` is part of the scope. Where this PRD and `docs/scope.md` disagree on a requirement's wording, `docs/scope.md` governs.

## 1. Problem statement

A solo consultant pays most business expenses on one main credit card, and a few on other cards that carry only a low volume of charges, and files a Schedule C every year. Today that means QuickBooks, which costs money every month, adds features a one-person business never uses, and still doesn't produce a file an accountant can trust line by line. It has no required business purpose, no record of who changed what, and no link from a booked expense back to the statement it came from.

The consultant's own v1, the earlier private prototype, proved that Claude can read a statement PDF and fill a spreadsheet. It also showed where that approach breaks. Rows can disappear without warning on long statements, credits and card payments have no place in the data, a renamed file gets past the duplicate check, and a page refresh loses the review.

QuickBucks fixes both. It turns a monthly card statement into a reviewed, categorized, defensible ledger in minutes. It checks that nothing was missed or invented, and it hands the accountant an export that matches the ledger exactly. It matters now because tax season comes every year, and each month that isn't captured cleanly becomes a reconstruction job later.

## 2. Goals

1. Enable the consultant to go from a statement PDF to a fully posted month in under 15 minutes for a typical 60-row statement.
2. Capture every transaction exactly: on every case in the gold eval set (R33), zero missed rows and zero invented rows, with date, amount and direction all correct.
3. Suggest the right Schedule C category on at least 90% of rows, mark 100% of card payments as Transfer, and handle 100% of finance charges by their card's answer, on the gold eval set.
4. Cut repeat work: by the third statement, most of the consultant's recurring vendors are categorized by a saved rule instead of the model.
5. Enable the consultant to hand the accountant a year-to-date export in under 1 minute, with every number tracing back to a statement line and every later change explained in the audit log.

## 3. Non-goals

From the excludes in `docs/scope.md`, QuickBucks will not include:

- An "Open in Google Sheets" button, or any Google Sheets sync. The .xlsx export opens in Google Sheets, but nothing syncs.
- Receipt photos.
- Email-in or text-in capture.
- Mileage tracking. The consultant uses the standard mileage rate, which is why gas and car repairs are pre-marked Personal (R35).
- Budgets and alerts.
- Deploying to Vercel or anywhere else. The build runs on the consultant's machine.
- Locking a year after filing.
- Splitting one charge into business and personal parts.
- Income and invoicing.
- Bank feeds (Plaid).
- More than one user.
- Reconciliation, meaning matching balances against the bank or card over time. Checking one statement's extracted rows against that statement's own printed summary (R29) is in scope and is not reconciliation.
- Any reports beyond the ledger grid, the .xlsx and the CSV.
- Editable or custom categories. The list is fixed at 21 (R35). Making it editable is the first planned revision.

Also out of scope for this build, and proposed for the first revision: entering cash expenses by hand, and changing a card's finance-charge answer once it's given (R36).

Things the reference does that are also out of scope at this level: TurboTax-powered filing, accountant log-in access, sales tax, bill pay, contractor and 1099 handling, profit-and-loss and balance-sheet reports, an AI chat assistant, and a mobile app.

## 4. Users & use cases

There is one user: a solo consultant who keeps their own books, pays most business expenses on one main credit card and a few on other low-volume cards, files Schedule C, and uses the standard mileage rate. They are comfortable with a spreadsheet but don't want to type rows into one.

**Monthly capture.** At the start of the month the consultant downloads last month's card statement PDF and uploads it to QuickBucks. Within a minute or two the Review queue fills with every transaction. Vendors they've seen before already carry a category marked RULE. The card payment is already marked Transfer, and a gas charge is already marked Personal. They fix two categories Claude guessed wrong, type a business purpose on each remaining row, and post. The month tab fills in and the summary grid updates. The first time they upload a statement from their low-volume second card, QuickBucks asks once whether that card's finance charges are a business expense. They answer no, and that card's interest charge arrives uncategorized and pre-marked Personal, now and on every later statement.

**A statement that doesn't add up.** A long statement comes back with a red banner at the top of the Review queue. The statement says 162 transactions and $8,410.22 in charges, but the app read 161 and $8,378.22, a difference of 1 row and $32.00. The line-by-line check points at the exact statement line it couldn't match. The consultant adds the missing row by hand, the banner clears, and posting unlocks. If they had judged the statement itself wrong, they could have confirmed the import anyway, and that decision would have been logged.

**Tax time.** In February the consultant notices a $240 software charge was posted as Office expense. They open the row, change the category to Software and subscriptions, and type "Annual license, not supplies". The change goes into the row's history. They void a duplicate subscription charge that was refunded, and it stays visible but leaves the totals. Then they export the year as an .xlsx and a year-to-date CSV grouped by Schedule C category, and send both to their accountant. When the accountant asks about a number, the consultant clicks the summary total, sees the rows behind it, and opens any row to show where it came from and every change made to it.

## 5. User stories

Each story lists the R-numbers it covers. A trace table at the end of this section maps every R-number to its stories.

### Must-have

**Sign-in and session**

- **US-01** As a new user, I want to sign up with email and password so that I can access the product. _(R27)_
- **US-02** As a returning user, I want to log in with email and password or with Google so that I can see my own data. _(R27)_
- **US-03** As a signed-in user, I want my session to persist across reloads so that I don't have to log in every time.
- **US-04** As a signed-in user, I want to log out so that my session ends.

**Capture and Review**

- **US-05** As the consultant, I want to upload a credit card statement PDF and have Claude (`claude-sonnet-5-5`) read every transaction into a Review queue, so that I never type a row by hand. _(R1, R30, R34)_
- **US-06** As the consultant, I want each Review row to show the date, the amount, a cleaned-up vendor name, a suggested Schedule C category and who chose it (RULE or MODEL), so that I can judge each suggestion at a glance. _(R2, R3)_
- **US-07** As the consultant, I want categories to come from one fixed list of 21 Schedule C categories, so that every expense lands on a real tax line. _(R35)_
- **US-08** As the consultant, I want to edit the vendor and the category of a row in Review without creating log entries, so that cleanup before posting stays fast. _(R4, R7)_
- **US-09** As the consultant, I want a row to be blocked from posting until it has a business purpose, so that every posted expense can be defended. _(R5)_
- **US-10** As the consultant, I want to exclude a row as Personal or Transfer, with card payments pre-marked Transfer and gas and car repairs pre-marked Personal, so that only real business expenses post. _(R6, R35)_
- **US-11** As the consultant, I want the app to check what it read against the statement's own printed summary, and to block posting when they disagree, so that a missed or invented row can't slip into my books. _(R29)_
- **US-12** As the consultant, I want the app to match the statement's own text line by line against the rows it read, and to flag any line with no row and any row with no line, so that I know exactly which row is wrong. _(R31)_

**Vendor rules**

- **US-13** As the consultant, I want saving a category for a vendor to save a rule, and that rule to fill in the vendor's category on later statements, so that I categorize each vendor only once. Sub-brands the statement prints differently, such as Google Ads and Google Cloud, are separate vendors with their own rules. _(R8, R9, R37)_
- **US-14** As the consultant, when I change a category in Review, I want to choose how the change affects the vendor's rule (update it, just this once, or mark the vendor as varying), so that a wrong rule is easy to fix, a one-off doesn't change the rule, and a vendor that varies isn't forced into one category. _(R10, R8)_

**Duplicates and provenance**

- **US-15** As the consultant, I want a statement I already imported to be refused, even under a different file name, so that nothing is counted twice. _(R11)_
- **US-16** As the consultant, I want posting to move a row to the ledger with a link to the statement and line it came from, so that every number traces to its source. _(R12)_
- **US-43** As the consultant, I want to discard a statement that was read badly, as long as nothing from it has posted, so that I can upload it again and get it right. _(R11)_

**Ledger**

- **US-17** As the consultant, I want a spreadsheet-style ledger with one tab per month and a Year tab, showing date, vendor, category, amount and supporting notes with totals, so that I can see my books the way I'm used to. _(R13)_
- **US-18** As the consultant, I want a summary grid of categories by month, where clicking any total lists the rows behind it, so that I can answer "what's in this number?" in one click. _(R14, R15)_
- **US-19** As the consultant, I want to click a ledger row to open a detail panel where I can edit any field, so that I can correct mistakes after posting. _(R16)_

**Audit trail**

- **US-20** As the consultant, I want every edit to a posted row to require a one-line reason and to be written to an audit log (who, when, field, old value, new value, reason), so that my accountant can see why any number changed. _(R17, R18)_
- **US-21** As the consultant, I want the database itself to refuse any change to or deletion of an audit-log entry, so that the history can be trusted even if the app has a bug. _(R19)_
- **US-22** As the consultant, I want the detail panel to show a row's full edit history, so that I can see everything that happened to it. _(R20)_
- **US-23** As the consultant, I want a row whose amount I changed to be marked "amount changed", so that nobody mistakes it for the original figure. _(R21)_
- **US-24** As the consultant, I want to void a posted row instead of deleting it, so that it stays visible and logged but drops out of the totals. _(R22)_

**Export**

- **US-25** As the consultant, I want to export one month, several months or the whole year as an .xlsx with one tab per month plus a Summary tab, named with its date range and the export date, so that I can open it in Google Sheets or send it on. _(R23, R25, R26)_
- **US-26** As the consultant, I want to export a year-to-date CSV grouped by Schedule C category with totals, named with its date range and the export date, so that my accountant gets exactly what they need. _(R24, R25, R26)_

**Seed, test statements and the gold eval**

- **US-27** As the consultant, I want the app to come seeded with a synthetic statement whose summary and balance equation match its lines, so that I can demo the full loop without real card data. _(R28)_
- **US-28** As the consultant, I want the build to include synthetic test statements with known answers (short, about 60 rows, 150+ rows, a transaction split across a page, and a payment and a refund), so that QA can prove extraction matches each one exactly. _(R32)_
- **US-29** As the consultant, I want the build to include the gold eval set in `evals/`, built from `docs/eval-plan.md`, with one script that runs extraction on every case and prints a two-tier scorecard, so that extraction quality is measured, not assumed, on every build and every change to extraction. _(R33)_

**Cards**

- **US-30** As the consultant, I want the app to ask once per card whether that card's finance charges (interest and card fees) are a business expense, and to handle them by that answer on every statement, so that my main card's finance charges are categorized automatically and a low-volume card's are kept out of my books. _(R36, R3)_

### Should-have

US-31 and US-32 are Must-have for this build (ledger L27). They keep their numbers and their place in this list. A Should-have that wasn't built is reported as "not built", not as a failure.

- **US-31** As the consultant, I want to see progress while a statement is being read (pages read, rows found so far), so that I know a long statement hasn't stalled.
- **US-32** As the consultant, I want to post every ready row in the Review queue at once, so that I don't click Post 60 times. Rows without a business purpose, excluded rows, and rows from a statement that is still flagged are skipped and listed.
- **US-33** As the consultant, I want a list of the statements I've imported, with the card's last four digits, the period, the row count and the check results, so that I can see which months are done.
- **US-34** As the consultant, I want to filter the Review queue to flagged rows only (missed, possibly invented, no business purpose yet), so that I can fix problems first.
- **US-35** As the consultant, I want my Review queue work saved as I go, so that a page refresh or a closed tab doesn't lose it.

### Nice-to-have

These are out of scope for this build. They're listed so the ideas aren't lost.

- **US-36** As the consultant, I want to add, rename or hide categories, so that the list fits my business. (Excluded at this level; planned as the first revision.)
- **US-37** As the consultant, I want to run the eval privately on my real card statements, on my machine only, so that I know how extraction does on real statements and not just generated ones. (Optional later step, outside the repo.)
- **US-38** As the consultant, I want to photograph receipts and attach them to ledger rows. (Excluded.)
- **US-39** As the consultant, I want to log business mileage. (Excluded.)
- **US-40** As the consultant, I want to lock a year after filing so that it can't be edited. (Excluded.)
- **US-41** As the consultant, I want to enter a cash expense by hand (tips, vendors that don't take cards, or vendors that discount for cash), so that every business expense is in one ledger. (Proposed for the first revision.)
- **US-42** As the consultant, I want to change a card's finance-charge answer after I've given it, so that a wrong answer doesn't cost me a click every month. (Proposed for the first revision.)

### R-number trace

| R | Stories | R | Stories | R | Stories |
|---|---------|---|---------|---|---------|
| R1 | US-05 | R13 | US-17 | R25 | US-25, US-26 |
| R2 | US-06 | R14 | US-18 | R26 | US-25, US-26 |
| R3 | US-06, US-30 | R15 | US-18 | R27 | US-01, US-02 |
| R4 | US-08 | R16 | US-19 | R28 | US-27 |
| R5 | US-09 | R17 | US-20 | R29 | US-11 |
| R6 | US-10 | R18 | US-20 | R30 | US-05 |
| R7 | US-08 | R19 | US-21 | R31 | US-12 |
| R8 | US-13, US-14 | R20 | US-22 | R32 | US-28 |
| R9 | US-13 | R21 | US-23 | R33 | US-29 |
| R10 | US-14 | R22 | US-24 | R34 | US-05 |
| R11 | US-15, US-43 | R23 | US-25 | R35 | US-07, US-10 |
| R12 | US-16 | R24 | US-26 | R36 | US-30 |
| | | | | R37 | US-13 |

## 6. Acceptance criteria

### Release acceptance bar (Definition of done)

The build is done when all four of these hold, as stated in `docs/scope.md`:

1. Every R-number (R1–R37) traces to at least one user story, and QA reports that story as passing.
2. The R33 gold eval set passes: the capture tier is exact on every case, category agreement is at least 90%, Transfer marking is 100%, and finance-charge handling is 100%.
3. The demo runs end to end on the seed statement (R28): sign in, upload, answer the finance-charge question (R36), review, post, view the ledger, edit a posted row with a reason, void a row, and export the .xlsx and the CSV.
4. Anything QA could not check is reported as untested, with a matching click-through item for the user. Nothing untested is reported as passing.

The criteria below are per story. At MVP every criterion means real data saved in the database and surviving a reload, behind a real sign-in.

### Sign-in and session

**US-01 Sign up**
- Given I am on the sign-up page, when I enter a new email and a password and submit, then my account is created, I am signed in, and I land on the Review queue.
- Given an email that already has an account, when I try to sign up with it, then I see an error and no second account is created.

**US-02 Log in**
- Given I have an account, when I log in with my email and password, then I land on my own data.
- Given I use the "Sign in with Google" button, when Google approves me, then I land on my own data. QA can't automate this path, so it is reported as untested with a click-through item for the user.
- Given a wrong password, when I submit, then I see an error and stay signed out.

**US-03 Session persists**
- Given I am signed in, when I reload the page or close and reopen the tab, then I am still signed in and see my data.

**US-04 Log out**
- Given I am signed in, when I log out, then I return to the log-in page, and opening any app page sends me back to log in.
- Given I am signed out, when anything asks the server for my data, then the server refuses it.

### Capture and Review

**US-05 Upload and read every transaction**
- Given I am signed in, when I upload a credit card statement PDF, then Claude (`claude-sonnet-5-5`) reads it and every transaction appears in the Review queue, saved, so a reload shows the same rows.
- Given a statement of any length, including one of 150+ rows over 6+ pages, when it is read, then every transaction is captured. No length limit cuts rows off.
- Given the model's reply is cut off, unreadable or empty, when the app processes it, then I see a clear error naming the statement, and the app never shows a short or empty list as if it were complete.
- Given any extracted row, then it has a signed amount and a direction: charge or credit. Payments and refunds are credits.

**US-06 Review row contents**
- Given a statement has been read, when I view the Review queue, then each row shows the date, the amount, a cleaned-up vendor name, a suggested category, and a marker reading RULE or MODEL.
- Given a vendor has a saved rule, or the row is a finance charge on a card answered yes (R36), then its row's marker reads RULE. Otherwise it reads MODEL.

**US-07 Fixed category list**
- Given any category picker in the app, then it offers exactly the 21 categories listed in R35, each with its Schedule C line, and nothing else.
- Given the model suggests something outside the list, then the app does not accept it as a category. The row is left uncategorized and must be categorized before it can post.
- Given Transfer and Personal, then they appear as exclusions, never as categories.

**US-08 Edit in Review, not logged**
- Given a row in Review, when I change its vendor or category, then the change is saved and survives a reload.
- Given a row in Review, when I change its amount, then it is marked "amount changed", and the mark stays after posting (R21).
- Given a statement in Review, then I can add a row by hand or delete a row. Deleted rows stay listed, with their original values, on the statement's record.
- Given any of these edits, then no audit-log entry is written.

**US-09 Business purpose required**
- Given a row with an empty business purpose, when I try to post it, then posting is blocked and the row tells me a business purpose is required.
- Given I add a business purpose, when I post, then the row posts.

**US-10 Exclude as Personal or Transfer**
- Given a card payment such as "Thank You Web $1,000", when the statement is read, then the row arrives pre-marked Transfer, and it is never counted as income or as an expense.
- Given a gas or car-repair charge, when the statement is read, then the row arrives pre-marked Personal.
- Given any row, when I mark it Personal or Transfer, or remove a pre-mark, then my choice is saved.
- Given an excluded row, then it can never post and never appears in the ledger, its totals or any export.

**US-11 Check against the statement's printed summary**
- Given a statement prints a transaction count, total charges and total credits, when it is read, then the app compares each one to what it extracted, using arithmetic in code and not the model.
- Given any figure doesn't match, then a banner at the top of the Review queue shows, for each figure, the statement's number, the extracted number and the difference, and no row from that statement can post.
- Given that banner, when I fix the rows so every figure matches, then the banner turns green and reads "Statement totals match", and posting unlocks.
- Given that banner, when I choose to confirm the import anyway, then I must give a one-line reason. Without one, the confirmation is refused. With one, posting unlocks, and my confirmation and its reason are written to the audit log.
- Given an import where neither the summary check nor the line check could run, then a red banner reads "This import couldn't be verified", no row from that statement can post, and **Confirm import anyway** works as it does for a mismatch. Once confirmed, the banner reads "Confirmed without verification". No eval case produces this state: QA's evidence is the unit test of the checks module (`docs/eval-plan.md`), and the banner itself is a manual check, reported separately and not part of QA's pass for R29 or R30.
- Given the statement prints no summary, then the import says there was no summary to check against.
- Given the statement prints a balance equation (previous balance, payments, credits, purchases, fees, interest, new balance) or section subtotals, then those are checked too, with the same banner and the same block on mismatch.

**US-12 Line-by-line check against the statement's text**
- Given a statement PDF with its own readable text, when it is read, then the app separately pulls the statement lines from that text and matches them one by one against the extracted rows.
- Given a statement line with no matching row, then it is flagged as missed, showing the line's text.
- Given an extracted row with no matching statement line, then it is flagged as possibly invented.
- Given a scanned PDF with no readable text, then the import says this check couldn't run.

### Vendor rules

**US-13 Save and apply rules**
- Given I save a category for a vendor in Review, then a rule from that vendor to that category is saved.
- Given a later statement contains that vendor, when it is read, then the row's category comes from the rule and is marked RULE.
- Given a row that isn't a finance charge, whose vendor has no rule and isn't marked Varies, and on which I haven't chosen **Just this once**, when I post it, then a rule from that vendor to the posted category is saved, whether the category came from Claude or from me.
- Given the statement prints sub-brands differently, such as Google Ads and Google Cloud, then they are cleaned up as separate vendors, each with its own rule.
- Given a statement is read, then Claude is asked for a category only on rows whose vendor has no rule and that aren't finance charges. A finance charge follows its card's answer (US-30), ahead of any vendor rule.

**US-14 Change a category: update the rule, just this once, or vendor varies**
- Given a row that isn't a finance charge, when I change its category in Review, then I choose **Update rule**, **Just this once** or **Vendor varies**.
- Given I choose **Update rule**, then the row takes the new category, the vendor's rule points to it (or a new rule is saved), and the next statement with that vendor gets it, marked RULE.
- Given I choose **Just this once**, then only this row changes. The vendor's rule, if any, stays, and no rule is saved.
- Given a vendor with no rule, when I change the row's category, choose **Just this once**, reload the page and post the row, then no rule is saved for that vendor.
- Given I choose **Vendor varies**, then the vendor's rule is removed, and from then on Claude suggests its category each time, marked MODEL, and posting saves no rule.
- Given a Varies vendor's row, when I choose **Update rule**, then the vendor has a rule again.
- Given I post a row whose category I changed without choosing, then it counts as **Update rule**, except for a Varies vendor, where it counts as **Just this once** and the vendor stays Varies.
- Given rows already in Review when a rule changes or a vendor becomes Varies, then they keep their current category. The change applies to statements read afterwards.

### Duplicates and provenance

**US-15 Refuse duplicates**
- Given I already imported a statement, when I upload the identical file again, even under a different name, then it is refused with a message, and nothing is imported.
- Given I upload a different file for the same card (last four digits) and the same statement period as one already imported, then it is refused the same way.
- Given a statement I discarded (US-43), then neither check counts it.

**US-16 Post with provenance**
- Given a ready row, when I post it, then it leaves the Review queue and appears in the ledger.
- Given any posted row, then its detail panel shows the statement it came from (card's last four digits, period, file name) and its line on that statement.

**US-43 Discard a bad import**
- Given a statement with no posted rows, when I discard it with a one-line reason, then its rows leave the Review queue and the statement is marked Discarded. Nothing is deleted.
- Given I try to discard without a reason, then the discard is refused.
- Given any row from the statement has posted, then the statement can't be discarded.
- Given a discard, then it is written to the audit log with its reason.
- Given a discarded statement, when I upload the same file again, or another statement for the same card and period, then it imports normally. A discarded statement doesn't count as a duplicate (R11).

### Ledger

**US-17 Month and Year tabs**
- Given posted rows, when I open the ledger, then I see one tab per month that has rows, plus a Year tab, each showing date, vendor, category, amount and supporting notes, with totals.
- Given a row, then it appears on the tab for the month of its transaction date and on the Year tab.

**US-18 Summary grid with drill-down**
- Given posted rows, when I open the summary, then I see a grid of categories by month, with totals.
- Given any total in the grid, when I click it, then I see exactly the rows that make it up, and they add up to it.

**US-19 Detail panel**
- Given a ledger row, when I click it, then a detail panel opens where I can edit any field: date, vendor, category, amount, business purpose and notes.

### Audit trail

**US-20 Reason required, every edit logged**
- Given I edit a posted row, when I try to save without a one-line reason, then the save is blocked.
- Given I save with a reason, then the change is saved, and one audit-log entry per changed field records who, when, the field, the old value, the new value and the reason.

**US-21 The log can't be changed**
- Given any audit-log entry, when anything tries to change or delete it, including a direct database command that skips the app, then the database refuses.

**US-22 Full history**
- Given a posted row, when I open its detail panel, then it shows every audit-log entry for that row, oldest to newest.

**US-23 Amount changes are marked**
- Given I change a posted row's amount, then the row is marked "amount changed" in the ledger and in its detail panel.

**US-24 Void, never delete**
- Given a posted row, then there is no way to delete it, only to void it.
- Given I void a row with a reason, then it stays visible in the ledger marked void, it leaves every total and the summary grid, and the void is written to the audit log.

### Export

**US-25 .xlsx export**
- Given posted rows, when I pick one month, several months or the whole year and export, then I download an .xlsx with one tab per chosen month plus a Summary tab.
- Given that file, then it opens in Google Sheets with its tabs intact, and its totals match the ledger's totals for the same months.
- Given any export, then its file name includes the date range and the export date.
- Given an export, then it is a copy. Changing the file changes nothing in QuickBucks.

**US-26 Year-to-date CSV**
- Given posted rows, when I export the year-to-date CSV, then it groups rows by Schedule C category, with a total for each category and a grand total.
- Given that file, then its totals match the ledger's year-to-date totals, and its name includes the date range and the export date.

### Seed, test statements and the gold eval

**US-27 Seed statement**
- Given a fresh Supabase project, when the seed script runs, then it creates a demo user and loads `evals/cases/C09/statement.pdf`, the same file the eval tests, not a copy.
- Given the seed statement, then it contains no real card data, its printed summary (count, total charges, total credits) and balance equation match its lines, and it passes the R29 check, with the banner reading "Statement totals match".
- Given the seed statement, then it includes one gas charge, so the demo shows a row pre-marked Personal, and one interest charge, so answering yes to the finance-charge question shows it categorized as Interest: other, marked RULE.
- Given the demo user, when they run the full loop (sign in, upload, answer the finance-charge question (R36), review, post, view the ledger, edit a posted row with a reason, void a row, export the .xlsx and the CSV), then every step works.

**US-28 Synthetic test statements**
- Given the build, then `evals/` includes synthetic statements with known answers for each R32 case: short (C01), about 60 rows (C02), 150+ rows (C03), a transaction split across a page (C04), and a payment and a refund (C05).
- Given QA runs extraction on each, then the extracted rows match the known answers exactly.

**US-29 Gold eval set (build task)**
This story is a build task for the backend engineer. Building `evals/` is not optional, and the build is not done without it.
- Given the build, then `evals/` contains the layout from `docs/eval-plan.md`: a README, `categories.json` (the same 21 categories the app uses), a generator, a runner, and cases C01–C09, each with `key.json`, `rules.json`, `card.json` (the card's finance-charge answer) and a generated `statement.pdf`.
- Given any case, then its answer key was written first and its PDF generated from the key. Nobody, human or model, read a PDF to produce a key.
- Given the generator, when a key's rows don't reproduce its printed summary and balance equation to the cent, then the key is rejected before any PDF is made.
- Given the cases, then they cover at least two statement layouts (A and B), a scanned PDF with no readable text (C07), a statement with no printed summary (C08), vendors with and without saved rules (C06), a card whose finance charges are answered no (C08), and the seed statement (C09).
- Given the runner, then it calls the same extraction code the upload uses (the same module, prompt and R29–R31 checks, not a copy), and it reads and writes no database.
- Given a run, then the runner prints one line per case and an overall result, and it exits with a failure code on FAIL:
  - **Capture (hard gate):** every row's date, amount and direction match the key, with no missed and no invented rows, on every case. One miss fails the build.
  - **Judgment:** category agreement is at least 90% of non-excluded rows, and every C06 rule-hit row carries its rule's category marked RULE. Transfer marking is 100%. Every finance charge is handled by its card's answer: categorized and marked RULE on a yes card, uncategorized and pre-marked Personal on a no card. Personal marking and vendor cleanup are reported with no bar.
  - **Checks of the checks:** with one row deleted from C01's correct rows, R29 and R31 both flag it as missed. With one row added, R31 flags it as possibly invented. R31 reports "couldn't run" on C07, and R29 reports "no summary" on C08. Any failure here fails the eval.
- Given QA, then it runs the eval and puts the scorecard in its report, following the repeat rule in `docs/eval-plan.md`, "Running it".
- Given any later change to the extraction code, the extraction prompt or the model, then the eval reruns without anyone asking.

### Cards

**US-30 Finance charges by card**
- Given I upload a statement from a card the app hasn't seen before (by its last four digits), when it is read, then a question at the top of the Review queue asks whether finance charges on that card (interest and card fees) are a business expense, and that statement's finance-charge rows can't post until I answer.
- Given I answer, then the answer is saved for that card, and I am never asked again for that card. A later statement from the same card uses the saved answer.
- Given a card answered yes, then its interest charges arrive categorized as Interest: other and its card fees as Bank and card fees, both marked RULE, even when a vendor rule says otherwise.
- Given a card answered no, then its finance charges still appear in Review, with no category and pre-marked Personal, so they don't post unless I change that.
- Given any of those rows, then I can still change the category or the exclusion in Review, as with any other row.
- Given I edit a finance-charge row in Review, then the edit changes only that row. It saves no vendor rule and doesn't change the card's answer.
- Given a card I've answered, then there is no way to change the saved answer in this build. A wrong answer is fixed row by row in Review.

## 7. Risks & assumptions

### Risks

- **Supabase setup and free-tier limits.** The app needs a Supabase project and a `.env` before it runs; it is not clone-and-go. On the free tier, a project pauses after a week without activity and has a 500 MB database cap, so a paused project looks like a broken app. Uploaded statement PDFs count against storage. This build's project is on the Pro plan, so it doesn't pause (L6).
- **Google sign-in can't be tested automatically.** Google blocks automated log-in, so QA covers email/password only. Google sign-in needs a Google OAuth client set up in the Supabase project, and it ships as a click-through item for the user.
- **Long statements and output limits.** v1 sent every page to Claude in one call with a 4,096-token reply limit, so long statements could lose rows silently. A 160-row statement needs the reply split by page or page range, or a much higher limit, plus detection of a truncated reply (R30). The join rule is decided (L11) and is in the contract's extract notes, with the current API facts for the model (L13). The R29 and R31 checks are the safety net. They must be built as core-loop code with full error handling, not as a "minimal" endpoint.
- **The MVP rule that "other endpoints can be minimal" against R29–R31.** The kit lets engineers keep non-core endpoints thin at MVP. `docs/scope.md` names R29–R31 as core loop. If an engineer reads them as secondary, the checks get thinned out and the eval's checks of the checks fail.
- **Engineers skip `evals/`.** R33 is a build task that is easy to treat as optional. The build brief must assign it to the backend engineer, and QA must run `evals/run.js`. Without it, Definition of done item 2 can't be met.
- **Reading the PDF's own text.** R31 needs a PDF text library that installs cleanly in Node, and statement lines must be matched despite wrapping, page breaks (C04) and column layouts (layout B). A weak matcher produces false "missed" flags, which clutter Review and can hide a real miss. The flags never block posting on their own.
- **Generating a scanned PDF.** C07 needs a PDF that holds only an image. If that takes a hard-to-install dependency, generate C07 once, keep the PDF on disk in `evals/` (nothing under `evals/` is committed to this repo), and note it in `evals/README.md`.
- **R19 needs database-level enforcement.** "The database refuses" means a Postgres trigger or revoked update and delete rights on the audit-log table, created in a migration, not a check in the API. Row Level Security alone doesn't stop the service role.
- **Two engineers in one Next.js app.** With the `nextjs` profile, backend and frontend share one app folder. Without a clear split (API route handlers and data code for one, pages and components for the other), parallel work collides. This build doesn't run them in parallel: it runs three stages in sequence, with named owners for the shared files (`docs/scope.md`, "Build stages").
- **Anthropic API dependency and cost.** Every upload and every eval run calls the Anthropic API, so the `.env` needs an API key. One full eval run reads about 17 pages and costs well under a dollar. Model output varies between runs, so judgment scores can move a few points.
- **Generated PDFs are cleaner than real statements.** An eval pass proves the pipeline and its checks work, not that extraction is accurate on real Chase statements.
- **Vendor names decide which rule applies.** Rules are matched on the cleaned vendor name, which the model produces. If it cleans "GOOGLE *ADS8812" to "Google Ads" one month and "Google" the next, the rule silently doesn't fire. The extraction prompt should include the vendor names the user already has, so the model reuses them. C06's Google Ads and Google Cloud rows catch an inconsistency.
- **Spotting finance charges.** R36 depends on extraction labelling each row as a finance charge or not. A missed label means an interest charge gets a model-chosen category on a no card, or misses its fixed category on a yes card. The eval's finance-charge check (C05, C08, C09) is the guard.
- **Real card data near the build.** The v1 folder holds two real Chase statements and a `.env`. None of it may be read or copied into QuickBucks (R28).

### Assumptions

- [ASSUMPTION] The Schedule C line numbers in R35 are correct. The consultant's accountant has not yet checked them.
- [ASSUMPTION] Finance charges on the main card are deductible and those on low-volume cards are not, as the consultant decides per card (R36). The accountant has not yet checked this.
- [ASSUMPTION] A credit that reverses interest or a card fee is a finance charge and follows its card's answer.
- [ASSUMPTION] A card's finance-charge answer is saved in the database against the user and the card's last four digits.
- [ASSUMPTION] A row's month tab comes from its transaction date, not its statement period, so a statement that spans two months puts rows on both tabs.
- [ASSUMPTION] "Who" in the audit log is the signed-in user's email. There is only one user.
- [ASSUMPTION] A void can't be undone. A mistaken void is fixed by adding a corrected row.
- [ASSUMPTION] Void rows appear in the .xlsx marked void and out of the totals, matching the ledger. The CSV leaves them out.
- [ASSUMPTION] Uploaded statement PDFs are stored in Supabase Storage, so the provenance link (R12) can open the original statement.
- [ASSUMPTION] The card's last four digits and the statement period come from the statement itself during extraction, and they are what the duplicate check uses (R11).
- [ASSUMPTION] A row the consultant adds by hand in Review from a missed line keeps that line's page, line and original text, and its provenance shows them with "added by hand". A row added by hand with no statement line behind it links to its statement only (the note under R12).

## 8. Open questions

- When the consultant changes a posted row's category in the ledger, should that also update the vendor's rule, as a Review edit does (R10)? The default is no, because only Review edits touch rules.
- Where do excluded rows go once a statement is done? The default is that they stay visible on the statement's record, marked Personal or Transfer, and never enter the ledger.
- When a statement stays flagged by R29 and the consultant neither fixes it nor confirms it, should its unflagged rows be postable? The default, following R29, is no: nothing from that statement posts.

None of these blocks building; each has a stated default.

Settled on 2026-12-21, after the spec was wargamed and red-teamed. Each is recorded in `docs/decisions.md` under "Decisions from the wargame", and the contract holds the detail:

- An import that neither check could verify is flagged as unverified and blocks posting until confirmed with a reason (the note under R30).
- **Just this once** is remembered on the row, so posting it later saves no rule, even for a vendor with no rule.
- Claude is asked for a category on every non-finance row whose vendor has no category rule, and that includes a vendor marked Varies (R10).
- The ledger and the year-to-date CSV open on the newest year with posted rows, and the Export panel has a year choice.
- A statement stuck at reading for more than 10 minutes counts as failed and can be retried or discarded. A statement refused as a card-and-period duplicate is kept as a failed record that says why.
- Uploads over 100 pages are refused.
- There is no landing page. `/` redirects to `/login` or `/review`.

## 9. Success metrics

**Leading indicators**
- The gold eval capture tier is exact on all nine cases, on every run.
- Category agreement is at least 90%, and Transfer marking is 100%, on the gold eval.
- On each new statement, the share of rows categorized by RULE rises, toward most rows by the third statement.
- The R29 banner appears on fewer than one statement in ten, and each time it does, the R31 check points to the problem line.

**Lagging indicators**
- The accountant accepts the year-to-date export without asking for the books to be redone.
- Every number in the export traces to a statement line, and every change after posting has a reason in the audit log.
- Time from statement to posted month stays under 15 minutes across a full tax year.
- The consultant cancels QuickBooks.
