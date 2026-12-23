# Reference brief — QuickBooks Solopreneur (with an earlier private prototype as the code reference)

**Company URL:** https://quickbooks.intuit.com/solopreneur/
**Repo URL:** an earlier private prototype (private repo, not linked), read from a local clone
**Language(s):** Python (FastAPI backend), JavaScript/JSX (React 19 + Vite + Tailwind frontend)

There are two references. QuickBooks Solopreneur is the product QuickBucks replaces. The earlier private prototype is the user's own v1 of QuickBucks: it reads statement PDFs with Claude and writes approved rows to Google Sheets. The QuickBooks facts come from Intuit's product and help pages, paraphrased; the facts about the earlier private prototype come from reading its code.

---

## What it does

QuickBooks Solopreneur is Intuit's bookkeeping and tax-prep app for one-person businesses: freelancers, sole proprietors and single-member LLCs filing Schedule C. The owner connects bank and card accounts, and the app downloads transactions and sorts them into tax categories based on Schedule C lines. The owner then marks each transaction business or personal, fixes categories, and runs reports or files taxes at year end. The earlier private prototype solves a narrower version of the same problem for a solo consultant. Instead of a bank feed, it reads a monthly statement PDF with Claude, lets the user review and edit the rows, and appends the approved rows to a Google Sheet with one tab per month.

## Core user flow

1. **Get transactions in.** QuickBooks pulls them from connected bank and card accounts. The earlier private prototype takes an uploaded statement PDF, turns each page into an image and asks Claude to extract every transaction.
2. **Auto-categorize.** QuickBooks suggests a category from the user's history and from other customers' choices, and applies rules for repeat merchants. The earlier private prototype asks Claude to pick from the categories already in the user's Google Sheet, and it flags any new category it invents.
3. **Review.** In QuickBooks the user filters by Business or Personal and fixes wrong or blank categories. In the earlier private prototype the user edits the vendor, amount, category and notes in a table, then approves rows one at a time or all at once.
4. **Record.** QuickBooks keeps the books itself. The earlier private prototype appends the approved rows to the matching month tab in Google Sheets and logs the statement's file name so it isn't processed twice.
5. **Hand off at tax time.** QuickBooks offers a Schedule C report, P&L, CSV export and TurboTax-powered filing; accountant access is only in the higher tier. The earlier private prototype's output is the Google Sheet itself, with a Summary tab.

## How it works (high level)

- **QuickBooks.** A bank feed brings transactions in, and an auto-categorizer suggests a category for each, which the user can correct. There are up to 30 rules, each matching on the description, that can rename a transaction, mark it business or personal, and set its category. Categories are predefined and follow Schedule C lines.
- **The earlier private prototype, extraction.** The backend turns each PDF page into a 200 DPI image and sends all the pages to Claude in a single call, with a prompt asking for JSON. Progress is streamed to the browser while parsing runs.
- **The earlier private prototype, storage.** There is no database. Google Sheets is the ledger, reached through a Google Drive MCP server that the backend starts as a subprocess. A local markdown file records which statements have been synced.
- **The earlier private prototype, state.** The frontend holds all review state in React and sends nothing to the server until sync, so a page refresh loses the review.

## Feature inventory

| Feature | What it does |
|---------|--------------|
| Bank and card feed | Connects accounts and downloads transactions automatically (QuickBooks) |
| Statement PDF upload | Drag-and-drop upload of a card or bank statement PDF, or a receipt image (the earlier private prototype) |
| AI extraction | Claude reads the page images and returns every transaction: date, cleaned vendor, raw description, amount, category, notes (the earlier private prototype) |
| Streaming parse progress | Live status updates while parsing: converting pages, sending to Claude, number of transactions found (the earlier private prototype) |
| Auto-categorization | Suggests a category per transaction (QuickBooks from history and crowd data; the earlier private prototype from the categories in the user's Sheet) |
| Schedule C categories | Default categories follow Schedule C lines (QuickBooks) |
| Custom categories | Add, edit or hide categories, up to 180, web only (QuickBooks; Intuit's pages contradict each other on this) |
| New-category alert | Flags a category Claude invented and lets the user map it to an existing one or keep it (the earlier private prototype) |
| Rules | Up to 30 rules matching on the description that rename, mark business or personal, and set a category (QuickBooks) |
| Business vs personal | A Type flag on each transaction separates deductible spending (QuickBooks) |
| Inline review and edit | An editable table for vendor, amount, category and notes before anything is saved (the earlier private prototype) |
| Approve and bulk approve | Approve rows one at a time or all at once; only approved rows sync (the earlier private prototype) |
| Month mismatch warning | Warns when the statement's period doesn't match the selected month (the earlier private prototype) |
| Duplicate statement check | Refuses a statement already logged as synced, matched by file name only (the earlier private prototype) |
| Sync to Google Sheets | Appends approved rows to the month tab and formats them (the earlier private prototype) |
| Sheet creation | Creates a yearly Sheet with 12 month tabs and a Summary tab (the earlier private prototype) |
| Year-based columns | 2025 has 7 columns; 2026 and later add a Client column (the earlier private prototype) |
| Processed-statements log | A history table of synced statements, with the transaction count and status (the earlier private prototype) |
| Success screen | A post-sync summary with the count, total and a link to the Sheet (the earlier private prototype) |
| Demo mode | "Try Demo" loads 15 sample transactions with no API key (the earlier private prototype) |
| Receipt capture | Photograph receipts and match them to transactions on mobile (QuickBooks) |
| Mileage tracking | Logs trips by phone GPS and produces a mileage log (QuickBooks) |
| Invoicing and payments | Branded invoices and estimates, paid by card, ACH, Apple Pay, PayPal or Venmo (QuickBooks) |
| Sales tax | Automated rate calculation (QuickBooks, Lite tier and up) |
| Bill pay | Tracks bills and vendors, with automated pay on Lite and up (QuickBooks) |
| Contractors and 1099 | Contractor payments and 1099 prep (QuickBooks) |
| Reports | P&L, balance sheet, cash flow, tax summary and a Schedule C report (QuickBooks; which ones you get depends on the tier) |
| Export | CSV export of transactions and reports; no one-click full export (QuickBooks) |
| Accountant access | Invite an accountant by email (QuickBooks, Simple Start tier only) |
| Tax filing | Expert Assisted Tax, powered by TurboTax, for Schedule C filers (QuickBooks) |
| Business goals | Set and track business goals (QuickBooks) |
| AI assistant | Intuit Intelligence chat for insights, in beta (QuickBooks) |
| Mobile app | iPhone, iPad and Android app for bookkeeping, receipts and mileage (QuickBooks) |
| Bank reconciliation | Not in Solopreneur; only in Simple Start and up (QuickBooks) |
| Pricing tiers | Free $0, Lite $20/mo, Simple Start $38/mo, one user on all tiers (QuickBooks) |

## Data model (if repo provided)

The earlier private prototype has no database. Its entities are Pydantic models plus rows in Google Sheets:

- **Transaction**: date, vendor, raw description, amount (a string such as "$142.30", always positive), category, an is-new-category flag, source account, client (2026 and later), notes, and an approved flag.
- **Parse result**: the list of transactions, the document type (bank statement, card statement or receipt), the statement period, the new categories, the file name and a preview image of page one.
- **Sync request and response**: the year, the month, the approved transactions and the file name in; the count, the total, the Sheet's total and the sync time back.
- **Log entry**: the processing date, file name, transaction count and status, kept as rows of a markdown table.
- **Google Sheet**: one Sheet per year, with 12 month tabs (columns Date, Vendor, Description, Amount, Category, [Client], Source Account, Notes) and a Summary tab. The Sheet is the source of truth for both the ledger and the category list.

There are no users, rules, statements-as-records, line provenance, voids or audit trail. QuickBucks adds all of these.

## Key files and folders (if repo provided)

| Path | What it does |
|------|--------------|
| `README.md` | A thorough overview: workflow, features, API table, and a "path to production" that recommends Supabase |
| The prototype's v1 PRD file | The v1 PRD, with P0/P1/P2 features, user stories, success metrics and open questions |
| `backend/main.py` | The FastAPI app: about 11 endpoints for upload (plain and streaming), demo, Sheet status and creation, categories, accounts, sync, log and summary |
| `backend/services/llm_parser.py` | Turns the PDF into images, sends them to Claude with the extraction prompt, and pulls the JSON out of the reply |
| `backend/services/mcp_sheets.py` | Reads, writes and creates Google Sheets through the Drive MCP subprocess |
| `backend/services/log_service.py` | Reads and appends `processed_statements.md` and checks for duplicates by file name |
| `backend/models.py` | The Pydantic models listed above |
| `frontend/src/App.jsx` | The main screen and the workflow state: upload, review, sync, success |
| `frontend/src/components/TransactionList.jsx` | The editable review table with approve and bulk approve |
| `frontend/src/components/CategoryAlert.jsx` | The UI for mapping a new category to an existing one |
| `frontend/src/components/UploadZone.jsx` | Drag-and-drop upload and the "Try Demo" button |
| `frontend/tailwind.config.js` | The prototype's theme: forest green `#154212`, slate blue `#496173`, Inter font |
| `Consulting_Expense_Tracker_*.html/.png` | Google Stitch mockups of the main and success screens |
| `Demo_Statements/` | Two Chase statement PDFs; see the flags below |

## Who it's for

The person who sets it up is a solo consultant or freelancer who files Schedule C and keeps their own books. That same person is the end user: they capture expenses each month and hand a clean file to their accountant at tax time.

## Things worth flagging

- **AI integration is the heart of the product.** The earlier private prototype sends every page image to Claude in a single call (model `claude-sonnet-4-20250514`, max 4,096 output tokens) and parses JSON out of free text. When parsing fails, it quietly returns zero transactions. Scope pins `claude-sonnet-5-5`. On a long statement, a 4,096-token ceiling could cut the reply off and lose rows without any warning. R29's code-side check against the statement's own totals is the fix, and it has no counterpart in v1.
- **The earlier private prototype can't represent credits or transfers.** It stores every amount as a positive string with a "$" prefix, and it has no notion of credits, card payments or a personal exclusion. R6 (Transfer and Personal) and R29 (totals for charges and credits) need signed numeric amounts and a transaction type from the very first extraction.
- **Duplicate detection only checks the file name.** The earlier private prototype checks the name in a markdown log, so renaming a file gets the statement past the check. R11 needs a stronger key, such as a hash of the file or the account plus the statement period.
- **QuickBucks deliberately goes further than QuickBooks on defensibility.** QuickBooks Solopreneur has no approve step, no required business purpose, no audit log, no void-only rule and no link back to the source line. Rules exist in both, but QuickBooks caps them at 30. Things QuickBooks has that scope excludes: receipts, mileage, invoicing, bank feeds, reconciliation and sheet sync.
- **Do not carry over sensitive material.** `Demo_Statements/` holds two real Chase statements (the file names show the card's last four digits). They are gitignored, but they must never become seed data; R28 requires a synthetic PDF. The repo's `CLAUDE.md` also lists real Google Sheet IDs, and a `.env` sits in the folder. Neither belongs in QuickBucks, which drops Google Sheets entirely.
