# User stories

_Level: MVP. Expanded from `docs/prd.md`._

Story numbers match the PRD's IDs (US-01 to US-35, plus US-43, a Must-have added after the PRD's first numbering and placed with US-15 and US-16). US-31 and US-32 sit under "Should-have" by their numbers and are Must-have for this build (ledger L27). Each story lists the R-numbers it covers from `docs/scope.md`, and the trace table at the end maps all of R1–R37 to stories. `docs/scope.md` governs wherever this file and it disagree. `docs/eval-plan.md` is part of the scope.

## Acceptance bar (Definition of done)

The build is done when all four of these hold, as stated in `docs/scope.md`:

1. Every R-number (R1–R37) traces to at least one user story, and QA reports that story as passing.
2. The R33 gold eval set passes: the capture tier is exact on every case, category agreement is at least 90%, Transfer marking is 100%, and finance-charge handling is 100%.
3. The demo runs end to end on the seed statement (R28): sign in, upload, answer the finance-charge question (R36), review, post, view the ledger, edit a posted row with a reason, void a row, and export the .xlsx and the CSV.
4. Anything QA could not check is reported as untested, with a matching click-through item for the user. Nothing untested is reported as passing.

## Screens and labels used below

These names are the shared vocabulary for the frontend engineer and QA. A story may add labels of its own.

| Page | Address | What's on it |
|------|---------|--------------|
| Sign up | `/signup` | Email and Password fields, a **Sign up** button, a link to Log in |
| Log in | `/login` | Email and Password fields, a **Log in** button, a **Sign in with Google** button, a link to Sign up |
| Review | `/review` | An **Upload statement** button, a banner area at the top, and the Review queue table |
| Ledger | `/ledger` | One tab per month, a **Year** tab and a **Summary** tab, an **Export** button, and the row detail panel |
| Statements | `/statements` | The list of imported statements (Should-have, US-33) |

Every signed-in page shows a **Log out** button in the header. After any sign-in, the user lands on `/review`.

There is no landing page (L21). `/` redirects to `/login` when signed out and to `/review` when signed in. Product pages are `/review` and `/ledger`, not `/app/*`. **Log out** lands on `/login`. These override the kit's frontend defaults.

`/auth/callback` is a client page that completes Google sign-in with the browser client and then goes to `/review` (L24). It is reachable while signed out and is exempt from the signed-out redirect. It waits for the session before it routes anywhere, and shows a failure state reading "Sign-in didn't complete. Try again." with a link to `/login` if the sign-in doesn't complete (S9).

Review queue columns, in order: Date, Amount, Vendor, Category, Source (**RULE** or **MODEL**), Business purpose, Exclude (a choice of none, **Personal** or **Transfer**), and a **Post** button.

## Control handles

The screens are laid out for a 1920x1080 viewport: on `/review`, the seed statement's 15 rows, the banner and the card question fit on one screen without scrolling (L25).

Every control below has both an accessible name (its visible label, or an `aria-label` that matches the name given here) and a `data-testid`. QA and the later recording script find controls by `data-testid`, never by vendor text or row position (L29). A row-level `data-testid` ends with the row's id. A Review row's id carries through posting: the ledger row built from it uses the same id in its handles, so a script can follow one row from Review to the ledger (S10). No two elements on a page share a `data-testid`.

| Control | `data-testid` |
|---------|---------------|
| Email and Password fields | `email-input`, `password-input` |
| **Log in**, **Sign up**, **Sign in with Google** | `login-button`, `signup-button`, `google-signin-button` |
| Link from Log in to Sign up, and back | `go-to-signup`, `go-to-login` |
| **Log out** | `logout-button` |
| **Upload statement** (the file input) | `upload-statement-input` |
| A statement listed above the queue (S5): **Read statement**, **Try again**, **Discard** | `read-statement-<statement id>`, `retry-statement-<statement id>`, `discard-unread-<statement id>` |
| The banner, and **Confirm import anyway**, its Reason field and **Confirm** | `summary-banner`, `confirm-import-button`, `confirm-import-reason`, `confirm-import-submit` |
| The card question's **Yes** and **No** | `card-answer-yes`, `card-answer-no` |
| A Review row | `review-row-<row id>` |
| A Review row's Vendor, Category, Business purpose and Exclude controls | `vendor-<row id>`, `category-<row id>`, `purpose-<row id>`, `exclude-<row id>` |
| **Update rule**, **Just this once**, **Vendor varies** | `rule-update-<row id>`, `rule-once-<row id>`, `rule-varies-<row id>` |
| **Post**, **Delete** on a row | `post-<row id>`, `delete-<row id>` |
| **Add row** (the general button, and the one on a missed line) | `add-row-button`, `add-row-<missed line id>` |
| **Post all ready** | `post-all-ready-button` |
| **Discard statement**, its Reason field and **Discard** | `discard-statement-button`, `discard-reason`, `discard-submit` |
| Ledger month tabs, **Year** tab, **Summary** tab | `tab-<YYYY-MM>`, `tab-year`, `tab-summary` |
| A ledger row (clicking it opens the detail panel) | `ledger-row-<row id>` |
| Detail panel fields, Reason and **Save** | `detail-date`, `detail-vendor`, `detail-category`, `detail-amount`, `detail-purpose`, `detail-notes`, `detail-reason`, `detail-save` |
| **Void**, its Reason field and confirm | `void-button`, `void-reason`, `void-confirm` |
| **Open statement** | `open-statement-button` |
| **Export**, the year choice, the month choices and whole-year choice | `export-button`, `export-year`, `export-month-<YYYY-MM>`, `export-whole-year` |
| The **.xlsx** and **Year-to-date CSV** choices, and **Download** | `export-xlsx`, `export-ytd-csv`, `export-download` |

The Category picker and the Exclude choice are native `<select>` elements, so the recording script and QA's select tool can drive them.

## Must-have

### Sign-in and session

### Story US-01 — Sign up with email and password

**Story:** As a new user, I want to sign up with email and password so that I can access the product.

**Covers:** R27

**Acceptance criteria:**

- Given I am on `/signup`, when I enter a new email and a password of at least 6 characters and click **Sign up**, then my account is created, I am signed in, and I land on `/review` with the **Log out** button visible.
- Given an email that already has an account, when I submit it on `/signup`, then an error reading "An account with this email already exists" appears, and I stay on `/signup`.
- Given a password shorter than 6 characters, when I click **Sign up**, then an error reading "Password must be at least 6 characters" appears, and no account is created.

**Priority:** Must-have
**Effort:** Small

### Story US-02 — Log in with email and password, or with Google

**Story:** As a returning user, I want to log in with email and password or with Google so that I can see my own data.

**Covers:** R27

**Acceptance criteria:**

- Given I have an account, when I enter my email and password on `/login` and click **Log in**, then I land on `/review` and see only my own statements and rows.
- Given a wrong password, when I click **Log in**, then an error reading "Email or password is incorrect" appears, and I stay on `/login`, signed out.
- Given I click **Sign in with Google** and Google approves me, then I land on `/review` signed in. QA can't automate this path, because Google blocks automated sign-in, so it is reported as untested with a click-through item for the user.
- Given two accounts, when I am signed in as one, then no page and no export shows the other account's data.

**Priority:** Must-have
**Effort:** Medium

### Story US-03 — Session persists across reloads

**Story:** As a signed-in user, I want my session to persist across reloads so that I don't have to log in every time.

**Acceptance criteria:**

- Given I am signed in on `/review`, when I reload the page, then I stay on `/review`, signed in, with the same rows showing.
- Given I am signed in, when I close the tab and open `/ledger` in a new one, then the ledger shows without asking me to log in.

**Priority:** Must-have
**Effort:** Small

### Story US-04 — Log out

**Story:** As a signed-in user, I want to log out so that my session ends.

**Acceptance criteria:**

- Given I am signed in, when I click **Log out**, then I land on `/login`, and the **Log out** button is gone.
- Given I have logged out, when I open `/review` or `/ledger` directly, then I am sent to `/login`.
- Given I have logged out, when anything asks the server for my data, then the server refuses with a "not signed in" error and returns no rows.

**Priority:** Must-have
**Effort:** Small

### Capture and Review

### Story US-05 — Upload a statement and read every transaction

**Story:** As the consultant, I want to upload a credit card statement PDF and have Claude (`claude-sonnet-5-5`) read every transaction into a Review queue, so that I never type a row by hand.

**Covers:** R1, R30, R34

**Acceptance criteria:**

- Given I am on `/review`, when I click **Upload statement** and choose a PDF, then a "Reading statement…" message shows. When reading finishes, every transaction on the statement appears as a row in the Review queue.
- Given rows have appeared, when I reload `/review`, then the same rows are still there, because they are saved.
- Given the 160-row test statement (eval case C03), when it is read, then the Review queue shows all 160 rows. No length limit cuts rows off.
- Given the model's reply is cut off, unreadable or empty, then a red error banner names the statement and says reading failed, and no partial list is shown as if it were complete.
- Given a file that isn't a PDF, when I upload it, then an error reading "Please upload a PDF statement" appears, and nothing is imported.
- Given a statement that was uploaded but not read, or whose reading failed, then `/review` lists it above the queue with its file name and its status or error message, a **Read statement** or **Try again** button, and a **Discard** button.
- Given any extracted row, then it is saved with a signed amount and a direction, charge or credit. Payments and refunds are credits, and the Amount column shows them as negative numbers.

**Priority:** Must-have
**Effort:** Large

### Story US-06 — See what each Review row says and who chose its category

**Story:** As the consultant, I want each Review row to show the date, the amount, a cleaned-up vendor name, a suggested Schedule C category and who chose it (RULE or MODEL), so that I can judge each suggestion at a glance.

**Covers:** R2, R3

**Acceptance criteria:**

- Given a statement has been read, when I view `/review`, then each row shows Date, Amount, Vendor (cleaned up, for example "Zoom" rather than "ZOOM.US 888-799-9666 CA"), Category and Source.
- Given a row whose vendor has a saved rule, a finance charge on a card answered yes (R36), or a row whose category I changed by hand and chose **Update rule** (US-14), then its Source shows **RULE**.
- Given a category Claude suggested that I haven't changed, including every row from a vendor marked Varies, then its Source shows **MODEL**.
- Given a row where I chose **Just this once** or **Vendor varies**, or a finance-charge row whose category I picked by hand, then no rule is saved (US-14), and its Source is empty.
- Given a row with no category yet (an off-list suggestion, or a finance charge waiting on the card question, US-30), then its Category is empty. Its Source reads "Waiting on card question" for the second kind and is empty for the first.

**Priority:** Must-have
**Effort:** Small

### Story US-07 — Categories come from a fixed list of 21

**Story:** As the consultant, I want categories to come from one fixed list of 21 Schedule C categories, so that every expense lands on a real tax line.

**Covers:** R35

**Acceptance criteria:**

- Given any Category picker in the app, when I open it, then it lists exactly the 21 categories in R35, each with its Schedule C line (for example "Travel (line 24a)"), and nothing else.
- Given the model suggests a category that isn't on the list, then the row's Category is empty, and the row can't post until I choose one.
- Given any Category picker, then Personal and Transfer don't appear in it. They appear only in the Exclude choice.

**Priority:** Must-have
**Effort:** Small

### Story US-08 — Edit, add and delete rows in Review, without logging

**Story:** As the consultant, I want to edit, add and delete rows in Review without creating log entries, so that cleanup and fixes before posting stay fast.

**Covers:** R4, R7, R21

**Acceptance criteria:**

- Given a row in Review, when I change its Vendor text and click away, then the new vendor shows, and it is still there after a reload.
- Given a row in Review, when I choose a different Category, then the new category shows, and it is still there after a reload.
- Given a row in Review, when I change its Amount, then the new amount shows with an "Amount changed" tag, and the tag stays on the row after it posts (R21).
- Given a statement in Review, when I click **Add row** and fill in Date, Amount, direction and Vendor, then the new row joins that statement's rows. Its source shows "added by hand" (US-16).
- Given a row in Review, when I click its **Delete** button and confirm, then the row leaves the queue, and it is listed with its original values under "Deleted rows" for that statement on `/review` (and on `/statements` if US-33 is built).
- Given any of these edits, then no audit-log entry is written (R7). After a row posts, its history in the detail panel starts at posting.

**Priority:** Must-have
**Effort:** Small

### Story US-09 — A business purpose is required to post

**Story:** As the consultant, I want a row to be blocked from posting until it has a business purpose, so that every posted expense can be defended.

**Covers:** R5

**Acceptance criteria:**

- Given a row with an empty Business purpose, then its **Post** button is disabled, and hovering over it shows "Add a business purpose to post".
- Given I type a business purpose, when I click **Post**, then the row posts.
- Given a business purpose of only spaces, then it counts as empty.

**Priority:** Must-have
**Effort:** Small

### Story US-10 — Exclude a row as Personal or Transfer

**Story:** As the consultant, I want to exclude a row as Personal or Transfer, with card payments pre-marked Transfer and gas and car repairs pre-marked Personal, so that only real business expenses post.

**Covers:** R6, R35

**Acceptance criteria:**

- Given a card payment row such as "Thank You Web $1,000", when the statement is read, then its Exclude shows **Transfer**.
- Given a gas or car-repair charge, when the statement is read, then its Exclude shows **Personal**.
- Given any row, when I set Exclude to Personal, Transfer or none, then my choice is still there after a reload.
- Given a row with Exclude set to Personal or Transfer, then its **Post** button is disabled, and the row never appears on `/ledger`, in any total, or in any export.
- Given a row with Exclude set to Personal or Transfer, then an empty Category box and an empty Business purpose box each read "Not needed: excluded", so I can see the row needs nothing more. A box that already holds a value keeps showing it.
- Given a card payment, then it is never counted as income or as an expense.

**Priority:** Must-have
**Effort:** Small

### Story US-11 — Check the extraction against the statement's printed summary

**Story:** As the consultant, I want the app to check what it read against the statement's own printed summary, and to block posting when they disagree, so that a missed or invented row can't slip into my books.

**Covers:** R29

**Acceptance criteria:**

- Given a statement prints a transaction count, total charges and total credits, when it is read, then the app compares each figure with the rows it extracted. The comparison is arithmetic in code, not a model judgment.
- Given any figure doesn't match, then a red banner at the top of `/review` reads "Statement totals don't match" and shows a table with one line per figure: Statement, Extracted and Difference. Every row from that statement has its **Post** button disabled.
- Given that banner, when I fix rows (edit an amount, add a missed row with **Add row**, or delete an invented row) until every figure matches, then the banner turns green and reads "Statement totals match", and posting unlocks.
- Given that banner, when I click **Confirm import anyway**, then a Reason field appears, and **Confirm** stays disabled until it holds a one-line reason.
- Given I type a reason and click **Confirm**, then posting unlocks for that statement, the banner reads "Confirmed despite mismatch", and an audit-log entry records the confirmation, its reason and the figures that differed.
- Given an import where neither the summary check nor the line check could run, then a red banner reads "This import couldn't be verified", no row from that statement can post, and **Confirm import anyway** works as it does for a mismatch. Once confirmed, the banner reads "Confirmed without verification". No eval case produces this state: QA's evidence is the unit test of the checks module (`docs/eval-plan.md`), and the banner itself is a manual check, reported separately and not part of QA's pass for R29 or R30.
- Editing or voiding a posted row doesn't change its statement's check or block that statement's remaining Review rows. For this check, a posted row counts at the amount it had when it posted.
- Given the statement prints no summary (eval case C08), then a grey banner reads "No printed summary to check against".
- Given the statement prints a balance equation (previous balance, payments, credits, purchases, fees, interest, new balance) or section subtotals, then those are checked too. A mismatch shows in the same banner and blocks posting the same way.
- Given the seed statement (C09), then the banner reads "Statement totals match".

**Priority:** Must-have
**Effort:** Large

### Story US-12 — Check every statement line against the rows

**Story:** As the consultant, I want the app to match the statement's own text line by line against the rows it read, and to flag any line with no row and any row with no line, so that I know exactly which row is wrong.

**Covers:** R31

**Acceptance criteria:**

- Given a statement PDF with readable text, when it is read, then the app pulls the transaction lines from that text, separately from the model, and matches each line to one extracted row.
- Given a statement line with no matching row, then a "Missed line" item appears under the banner, showing the line's text and page, with an **Add row** button that fills in a new row from it.
- Given an extracted row with no matching statement line, then the row shows a "Possibly invented" tag.
- Given a scanned PDF with no readable text (eval case C07), then a grey banner reads "Line check couldn't run: this PDF has no readable text".
- Given every line and row match, then no tags or "Missed line" items show.

**Priority:** Must-have
**Effort:** Large

### Vendor rules

### Story US-13 — Save a vendor rule and apply it to later statements

**Story:** As the consultant, I want saving a category for a vendor to save a rule, and that rule to fill in the vendor's category on later statements, so that I categorize each vendor only once.

**Covers:** R8, R9, R37

**Acceptance criteria:**

- Given a row that isn't a finance charge, when I change its Category in Review and choose **Update rule**, then a rule from that vendor to that category is saved (US-14).
- Given a row that isn't a finance charge, whose vendor has no rule and isn't marked Varies, and on which I haven't chosen **Just this once**, when I post it, then a rule from that vendor to the posted category is saved, whether the category came from Claude or from me.
- Given a later statement with that vendor, when it is read, then the row's Category comes from the rule, and its Source shows **RULE**.
- Given the statement prints sub-brands differently, such as "GOOGLE *ADS8812" and "GOOGLE *CLOUD 4471", then Vendor shows "Google Ads" and "Google Cloud" as separate vendors, each with its own rule (R37).
- Given a vendor that already has a rule, when a later statement prints it with a different reference number, then Vendor shows the same cleaned name, and the rule applies. Names match ignoring case and punctuation, so "Google Ads" and "GOOGLE ADS." are the same vendor (R9). The app gives Claude the vendor names already saved, so it reuses them.
- Given a statement is read, then Claude is asked for a category only on rows whose vendor has no rule and that aren't finance charges. A finance charge follows its card's answer (US-30), ahead of any vendor rule.

**Priority:** Must-have
**Effort:** Medium

### Story US-14 — Change a category: update the rule, just this once, or vendor varies

**Story:** As the consultant, when I change a category in Review, I want to choose how the change affects the vendor's rule, so that a wrong rule is easy to fix, a one-off doesn't change the rule, and a vendor that varies isn't forced into one category.

**Covers:** R10, R8

**Acceptance criteria:**

- Given a row that isn't a finance charge, when I choose a different Category, then three buttons appear next to it: **Update rule**, **Just this once** and **Vendor varies**.
- Given I click **Update rule**, then the row takes the new category, the vendor's rule points to it (or a new rule is saved if there was none), and the row's Source shows **RULE**. The next statement with that vendor arrives with the new category, marked **RULE**.
- Given I click **Just this once**, then only this row changes, and its Source is empty. The vendor's rule, if it has one, stays as it was, and no rule is saved.
- Given a vendor with no rule, when I change the row's category, choose **Just this once**, reload the page and post the row, then no rule is saved for that vendor.
- Given I click **Vendor varies**, then this row takes the new category, its Source is empty, the vendor's rule is removed, and the vendor is marked Varies.
- Given a vendor marked Varies, when a later statement is read, then its rows arrive with a category Claude suggested, marked **MODEL**, and posting them saves no rule.
- Given a Varies vendor's row, when I change its Category and click **Update rule**, then the vendor has a rule again, and the next statement arrives with that category, marked **RULE**.
- Given I changed a row's Category but clicked none of the three buttons, when I click **Post**, then it counts as **Update rule**. For a vendor marked Varies, it counts as **Just this once**, and the vendor stays Varies.
- Given other rows from the same vendor are already in Review when I click any of the three, then they keep their current category. The change applies to statements read afterwards.
- Given a finance-charge row, when I change its Category, then no buttons appear. Only that row changes. No vendor rule is saved or updated, and the card's answer stays the same (the R8 and R10 note in `docs/scope.md`).

**Priority:** Must-have
**Effort:** Medium

### Duplicates and provenance

### Story US-15 — Refuse a statement already imported

**Story:** As the consultant, I want a statement I already imported to be refused, even under a different file name, so that nothing is counted twice.

**Covers:** R11

**Acceptance criteria:**

- Given I already imported a statement, when I upload the identical file again, even renamed, then an error reading "This statement was already imported" appears, and no rows are added.
- Given I upload a different file for the same card (last four digits) and the same statement period as one already imported, then the same error appears, and no rows are added.
- Given a statement from the same card for a different period, then it imports normally.
- Given a statement I discarded (US-43), then neither check counts it, and the same file or another statement for the same card and period imports normally.

**Priority:** Must-have
**Effort:** Small

### Story US-16 — Post a row with a link to its source

**Story:** As the consultant, I want posting to move a row to the ledger with a link to the statement and line it came from, so that every number traces to its source.

**Covers:** R12

**Acceptance criteria:**

- Given a ready row (a business purpose, a category, no exclusion, and its statement not blocked), when I click **Post**, then the row leaves the Review queue and appears on its month tab on `/ledger`.
- Given a posted row, when I open its detail panel, then a Source section shows the card's last four digits, the statement period, the file name and the page and line number.
- Given a posted row that was added by hand in Review to fix a missed line, then its Source section shows the statement, the page and line number of that line, and "added by hand".
- Given the Source section, when I click **Open statement**, then the original PDF opens.

**Priority:** Must-have
**Effort:** Medium

### Story US-43 — Discard a bad import

**Story:** As the consultant, I want to discard a statement that was read badly, as long as nothing from it has posted, so that I can upload it again and get it right.

**Covers:** R11

**Acceptance criteria:**

- Given a statement in Review with no posted rows, then a **Discard statement** button shows for it on `/review` (and on `/statements` if US-33 is built).
- Given I click **Discard statement**, then a Reason field appears, and **Discard** stays disabled until it holds a one-line reason.
- Given I type a reason and click **Discard**, then the statement's rows leave the Review queue, and the statement is marked "Discarded". Its rows are not listed under "Deleted rows". Nothing is deleted: the record, its rows and its PDF are kept.
- Given any row from the statement has posted, then **Discard statement** doesn't show, and the server refuses a discard with "This statement has posted rows and can't be discarded".
- Given a discard, then an audit-log entry records who, when, the statement's status changing to discarded, and the reason.
- Given a discarded statement, when I upload the same file again, or another statement for the same card and period, then it imports normally (US-15).

**Priority:** Must-have
**Effort:** Small

### Ledger

### Story US-17 — Month tabs and a Year tab

**Story:** As the consultant, I want a spreadsheet-style ledger with one tab per month and a Year tab, showing date, vendor, category, amount and supporting notes with totals, so that I can see my books the way I'm used to.

**Covers:** R13

**Acceptance criteria:**

- Given posted rows, when I open `/ledger`, then I see one tab per month that has rows (for example "Jan 2026"), plus **Year** and **Summary** tabs.
- Given a month tab, then it shows columns Date, Vendor, Category, Amount and Notes (the business purpose and any notes), and a Total row at the bottom.
- Given a row, then it appears on the tab for the month of its transaction date, and on the **Year** tab.
- Given the **Year** tab, then its total equals the sum of the month tabs' totals.

**Priority:** Must-have
**Effort:** Medium

### Story US-18 — Summary grid with drill-down

**Story:** As the consultant, I want a summary grid of categories by month, where clicking any total lists the rows behind it, so that I can answer "what's in this number?" in one click.

**Covers:** R14, R15

**Acceptance criteria:**

- Given posted rows, when I open the **Summary** tab, then I see a grid with one row per category that has posted rows, one column per month, and totals for each row and column.
- Given any total in the grid, when I click it, then a list opens showing exactly the rows that make it up, and their amounts add up to that total.

**Priority:** Must-have
**Effort:** Medium

### Story US-19 — Open a row's detail panel and edit any field

**Story:** As the consultant, I want to click a ledger row to open a detail panel where I can edit any field, so that I can correct mistakes after posting.

**Covers:** R16

**Acceptance criteria:**

- Given a ledger row, when I click it, then a detail panel opens with editable fields for Date, Vendor, Category, Amount, Business purpose and Notes, plus a **Save** button.
- Given I change a field and save it with a reason (US-20), then the ledger shows the new value, and it is still there after a reload.

**Priority:** Must-have
**Effort:** Medium

### Audit trail

### Story US-20 — A reason for every edit, and every edit logged

**Story:** As the consultant, I want every edit to a posted row to require a one-line reason and to be written to an audit log (who, when, field, old value, new value, reason), so that my accountant can see why any number changed.

**Covers:** R17, R18

**Acceptance criteria:**

- Given I change a field in the detail panel, when the Reason field is empty, then **Save** is disabled.
- Given I type a reason and click **Save**, then the change is saved, and one audit-log entry per changed field records who (my email), when, the field, the old value, the new value and the reason.

**Priority:** Must-have
**Effort:** Medium

### Story US-21 — The database refuses to change the log

**Story:** As the consultant, I want the database itself to refuse any change to or deletion of an audit-log entry, so that the history can be trusted even if the app has a bug.

**Covers:** R19

**Acceptance criteria:**

- Given an audit-log entry, when anything tries to update or delete it, including a direct database command run with full privileges outside the app, then the database refuses with an error, and the entry is unchanged.
- Given the app, then it offers no way to edit or delete a log entry.

**Priority:** Must-have
**Effort:** Small

### Story US-22 — See a row's full history

**Story:** As the consultant, I want the detail panel to show a row's full edit history, so that I can see everything that happened to it.

**Covers:** R20

**Acceptance criteria:**

- Given a posted row, when I open its detail panel, then a History section lists every audit-log entry for that row, oldest first. Each shows who, when, the field, the old value, the new value and the reason.
- Given a row with no edits since posting, then the History section reads "No changes since posting".

**Priority:** Must-have
**Effort:** Small

### Story US-23 — Amount changes are marked

**Story:** As the consultant, I want a row whose amount I changed to be marked "amount changed", so that nobody mistakes it for the original figure.

**Covers:** R21

**Acceptance criteria:**

- Given I change a posted row's Amount and save it with a reason, then the row shows an "Amount changed" tag on its ledger tab and in its detail panel.
- Given I change only other fields, then no tag appears.

**Priority:** Must-have
**Effort:** Small

### Story US-24 — Void a row instead of deleting it

**Story:** As the consultant, I want to void a posted row instead of deleting it, so that it stays visible and logged but drops out of the totals.

**Covers:** R22

**Acceptance criteria:**

- Given a posted row, then the detail panel has a **Void** button and no Delete button anywhere.
- Given I click **Void**, type a reason and confirm, then the row stays on its ledger tab, struck through with a "Void" tag, and its amount leaves the tab total, the **Year** total and the **Summary** grid.
- Given a voided row, then its History shows the void with the reason.

**Priority:** Must-have
**Effort:** Small

### Export

### Story US-25 — Export an .xlsx

**Story:** As the consultant, I want to export one month, several months or the whole year as an .xlsx with one tab per month plus a Summary tab, named with its date range and the export date, so that I can open it in Google Sheets or send it on.

**Covers:** R23, R25, R26

**Acceptance criteria:**

- Given posted rows, when I click **Export** on `/ledger`, then I can choose one month, several months or the whole year, and choose **.xlsx**.
- Given I click **Download**, then an .xlsx downloads with one tab per chosen month and a Summary tab, and its totals match the ledger's totals for those months.
- Given the file, then its name includes the date range and the export date, for example `QuickBucks_2026-01_to_2026-03_exported_2026-04-02.xlsx`.
- Given the file is uploaded to Google Sheets, then it opens with all its tabs. QA can't drive Google Sheets, so this is a click-through item for the user. This is a manual check for the user. It is reported separately and is not part of QA's pass for R23.
- Given I change the downloaded file, then nothing in QuickBucks changes.

**Priority:** Must-have
**Effort:** Medium

### Story US-26 — Export a year-to-date CSV by Schedule C category

**Story:** As the consultant, I want to export a year-to-date CSV grouped by Schedule C category with totals, named with its date range and the export date, so that my accountant gets exactly what they need.

**Covers:** R24, R25, R26

**Acceptance criteria:**

- Given posted rows, when I choose **Year-to-date CSV** in the Export panel and click **Download**, then a CSV downloads with rows grouped by Schedule C category, a total line after each category, and a grand total.
- Given the file, then its grand total matches the ledger's year-to-date total, and voided rows are left out.
- Given the file, then its name includes the date range and the export date, for example `QuickBucks_YTD_2026-01-01_to_2026-04-02_exported_2026-04-02.csv`.

**Priority:** Must-have
**Effort:** Small

### Seed, test statements and the gold eval

### Story US-27 — A seeded demo statement

**Story:** As the consultant, I want the app to come seeded with a synthetic statement whose summary and balance equation match its lines, so that I can demo the full loop without real card data.

**Covers:** R28

**Acceptance criteria:**

- Given a fresh Supabase project, when the seed script runs, then it creates a demo user with an email and password, and makes `evals/cases/C09/statement.pdf` available to upload. The seed keeps no copy of its own.
- Given the seed statement, then it contains no real card data, and its printed summary (count, total charges, total credits) and balance equation match its lines.
- Given I upload the seed statement as the demo user, then the banner reads "Statement totals match", one gas charge arrives pre-marked **Personal**, the finance-charge question appears, and answering **Yes** gives its interest charge the category "Interest: other", marked **RULE**.
- Given the demo user, when they sign in, upload, answer the finance-charge question, review, post, view the ledger, edit a posted row with a reason, void a row, and export the .xlsx and the CSV, then every step works. This is item 3 of the Definition of done.
- Given `npm run reset-demo`, then it retires the demo account (its email changes to a dated "retired" address, and its rows and audit log are left untouched) and creates a fresh demo user with the standard email and password, so the seed statement can be uploaded again. It never touches any account other than the demo user's. This keeps R19: nothing in the audit log is changed or deleted.

**Priority:** Must-have
**Effort:** Medium

### Story US-28 — Synthetic test statements with known answers

**Story:** As the consultant, I want the build to include synthetic test statements with known answers, so that QA can prove extraction matches each one exactly.

**Covers:** R32

**Acceptance criteria:**

- Given the build, then `evals/cases/` holds synthetic statements with answer keys for each R32 case: short (C01), about 60 rows (C02), 150+ rows (C03), a transaction split across a page (C04), and a payment and a refund (C05).
- Given QA runs extraction on each, then the extracted rows match the answer key exactly, with no missed rows and no invented rows.

**Priority:** Must-have
**Effort:** Small (the statements themselves are built in US-29)

### Story US-29 — The gold eval set (build task, backend engineer)

**Story:** As the consultant, I want the build to include the gold eval set in `evals/`, built from `docs/eval-plan.md`, with one script that runs extraction on every case and prints a two-tier scorecard, so that extraction quality is measured, not assumed, on every build and every change to extraction.

**Covers:** R33

This is a build task owned by the backend engineer. The build is not done without it. `docs/eval-plan.md` is its full specification.

**Acceptance criteria:**

- Given the build, then `evals/` contains `README.md`, `categories.json` (the same 21 categories the app uses), `generate.js`, `run.js` and cases C01–C09. Each case has `key.json`, `rules.json`, `card.json` and a generated `statement.pdf`.
- Given any case, then its answer key was written first and its PDF generated from the key. No person or model read a PDF to make a key.
- Given `generate.js`, when a key's rows don't reproduce its printed summary and balance equation to the cent, then the key is rejected and no PDF is made.
- Given the cases, then they cover:
  - two layouts (A and B)
  - a scanned PDF with no readable text (C07)
  - no printed summary (C08)
  - saved vendor rules, sub-brands with separate rules, and a Varies vendor (C06)
  - a card answered no on finance charges (C08)
  - a fee-reversal credit (C05)
  - the seed statement (C09)
- Given `run.js`, then it calls the same extraction code the upload uses (the same module, prompt and R29–R31 checks, not a copy), and it reads and writes no database.
- Given `node evals/run.js`, then it prints one line per case and then totals and an overall **PASS** or **FAIL**, and it exits with a non-zero code on FAIL. A FAIL lists the rows involved.
- Given the capture tier, then every case must match its key exactly on date, amount and direction, with no missed and no invented rows. One miss fails the build.
- Given the judgment tier, then category agreement is at least 90% of non-excluded rows, every C06 rule-hit row carries its rule's category marked **RULE** (including Google Ads and Google Cloud as separate vendors), every C06 row from a Varies vendor comes back marked **MODEL**, Transfer marking is 100%, and finance-charge handling is 100%. Personal marking and vendor cleanup are reported with no bar.
- Given the checks of the checks, then all of these hold:
  - With one row deleted from C01's correct rows, R29 and R31 both flag it as missed.
  - With one row added, R31 flags it as possibly invented.
  - R31 reports "couldn't run" on C07.
  - R29 reports "no summary" on C08.
  - On every other case, R29 and R31 pass on a correct extraction.
- Given QA, then it runs the eval and puts the scorecard in its report, following the repeat rule in `docs/eval-plan.md`, "Running it".

**Priority:** Must-have
**Effort:** Large

### Cards

### Story US-30 — Finance charges handled by each card's answer

**Story:** As the consultant, I want the app to ask once per card whether that card's finance charges (interest and card fees) are a business expense, and to handle them by that answer on every statement, so that my main card's finance charges are categorized automatically and a low-volume card's are kept out of my books.

**Covers:** R36, R3

**Acceptance criteria:**

- Given I upload a statement from a card the app hasn't seen before (by its last four digits), when it is read, then a question at the top of `/review` reads "Are finance charges on card ending 1234 a business expense?" with **Yes** and **No** buttons. That statement's finance-charge rows have **Post** disabled until I answer, and until then they show an empty Category and the Source "Waiting on card question".
- Given I answer, then the answer is saved for that card, and the question never appears again for that card. A later statement from the same card uses the saved answer.
- Given a card answered **Yes**, then its interest charges arrive with the category "Interest: other" and its card fees with "Bank and card fees", both with Source **RULE**, even when a vendor rule says otherwise.
- Given a card answered **No**, then its finance charges still appear in Review, with an empty Category and Exclude set to **Personal**.
- Given a credit that reverses interest or a card fee, then it counts as a finance charge and follows its card's answer.
- Given any of those rows, then I can still change its Category or Exclude, as with any other row.
- Given I edit a finance-charge row in Review, then only that row changes. No vendor rule is saved, and the card's answer doesn't change.
- Given a card I've answered, then no screen lets me change the saved answer in this build.

**Priority:** Must-have
**Effort:** Medium

## Should-have

US-31 and US-32 are Must-have for this build (L27): the demo can't fit its time without them. They keep their numbers and their place here. QA gates each on its own result. US-33, US-34 and US-35 stay Should-have, and one that wasn't built is reported as "not built", not as a failure.

### Story US-31 — See progress while a statement is read

**Story:** As the consultant, I want to see progress while a statement is being read, so that I know a long statement hasn't stalled.

**Acceptance criteria:**

- Given I upload a statement, while it is read, then a progress message updates with pages read and rows found so far, for example "Page 3 of 6, 74 rows found".

**Priority:** Must-have (for this build, L27)
**Effort:** Medium

### Story US-32 — Post every ready row at once

**Story:** As the consultant, I want to post every ready row in the Review queue at once, so that I don't click Post 60 times.

**Acceptance criteria:**

- Given the Review queue has ready rows, when I click **Post all ready**, then every ready row posts.
- Given some rows aren't ready (no business purpose, excluded, or from a blocked statement), then they stay in Review, and a message lists how many were skipped and why.

**Priority:** Must-have (for this build, L27)
**Effort:** Small

### Story US-33 — See the statements I've imported

**Story:** As the consultant, I want a list of the statements I've imported, so that I can see which months are done.

**Acceptance criteria:**

- Given I have imported statements, when I open `/statements`, then each one shows the card's last four digits, the statement period, the row count, the R29 and R31 check results, and how many rows are still in Review.

**Priority:** Should-have
**Effort:** Small

### Story US-34 — Show flagged rows only

**Story:** As the consultant, I want to filter the Review queue to flagged rows only, so that I can fix problems first.

**Acceptance criteria:**

- Given the Review queue, when I tick **Flagged only**, then it shows only rows tagged "Possibly invented", rows without a business purpose, and finance-charge rows waiting on the card question, plus the "Missed line" items.
- Given I untick it, then all rows show again.

**Priority:** Should-have
**Effort:** Small

### Story US-35 — Review work is saved as I go

**Story:** As the consultant, I want my Review queue work saved as I go, so that a page refresh or a closed tab doesn't lose it.

**Acceptance criteria:**

- Given I edit a vendor, category, business purpose or exclusion in Review, when I reload or close and reopen the tab, then every edit is still there.

**Priority:** Should-have
**Effort:** Small (US-05 and US-08 already save every edit; this story confirms nothing is held only in the browser)

## Nice-to-have

These are out of scope for this build and are not expanded.

- US-36: Add, rename or hide categories. Excluded here, and planned as the first revision.
- US-37: Run the eval privately on real card statements, on the consultant's machine only.
- US-38: Photograph receipts and attach them to ledger rows. Excluded.
- US-39: Log business mileage. Excluded.
- US-40: Lock a year after filing. Excluded.
- US-41: Enter a cash expense by hand. Proposed for the first revision.
- US-42: Change a card's finance-charge answer. Proposed for the first revision.

## R-number trace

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
| R9 | US-13 | R21 | US-08, US-23 | R33 | US-29 |
| R10 | US-14 | R22 | US-24 | R34 | US-05 |
| R11 | US-15, US-43 | R23 | US-25 | R35 | US-07, US-10 |
| R12 | US-16 | R24 | US-26 | R36 | US-30 |
| | | | | R37 | US-13 |

## Edge cases to discuss

- **A long statement read in pieces.** If the app reads a 160-row statement a few pages at a time, a transaction split across a page break (C04) could be read twice or not at all. This is decided (L11): the whole PDF is attached to each call, each call asks only for rows whose first line starts in its page range, rows are keyed by page and line, and nothing is de-duplicated by value. The contract's extract notes hold the rule.
- **Matching statement lines that wrap.** A description that wraps onto two lines, or layout B's sections, could make US-12 report false "Missed line" items. A line-check flag never blocks posting on its own (T4): only a totals mismatch (R29) or an unverified import does. False flags still cost the user's trust and time, so tune the matcher on C02 and C04 before relying on it.
- **Confirming sign-up by email.** For US-01 to land straight on `/review`, the Supabase project needs email confirmation turned off. It is off in this project (L6). QA's sign-up depends on that. It has to be turned back on before any deploy.
- **An import nothing could verify.** A scan with no printed summary gives the app nothing to check against. It is flagged as unverified and blocks posting until the user confirms it with a reason (the note under R30 in `docs/scope.md`). US-11 carries the criterion.
- **A statement left at "Reading statement…".** A read that has run for more than 10 minutes counts as failed, with the message "Reading was interrupted. Try again." (L10). It then appears above the queue under US-05's last criterion.
- **Just this once, then a reload.** The choice is saved on the row, so posting after a reload still saves no rule (R8's note, R10).
- **A statement whose period spans two months.** Rows land on their own transaction-date tabs (US-17). The duplicate check (US-15) uses the statement period, not the months, so a statement for 15 Jan to 14 Feb and one for 1 Feb to 28 Feb on the same card are different statements and both import.
- **Two identical charges on the same day.** Two $9.99 charges from the same vendor on one date are two real rows. The line check (US-12) has to match them one to one, by page and line, and not merge them.

## Questions for the team

1. When the consultant changes a posted row's category in the ledger, should it also update the vendor's rule, as a Review edit does (R10)? The PRD's default is no: only Review edits touch rules.
2. Where do excluded rows live once a statement is done? The PRD's default is that they stay visible on the statement's record, marked Personal or Transfer, and never enter the ledger. That fits `/statements` (US-33) if it's built.
3. If a statement stays blocked by R29 and the consultant neither fixes it nor confirms it, should its unflagged rows be postable? The PRD's default, following R29, is no.
