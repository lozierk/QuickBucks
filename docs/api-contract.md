# API contract

_Sprint Zero build. Stack: nextjs. Data layer: supabase. Level: MVP._

This file is the shared interface for QuickBucks. The backend engineer implements it, the frontend engineer consumes it, and QA validates against it. `docs/scope.md` governs every requirement (R1–R37). Story numbers (US-xx) refer to `docs/user-stories.md`. Every endpoint lists the R-numbers it serves, and the R-trace table at the end maps all of R1–R37 to endpoints, fields and scripts.

## Auth

All user-facing auth is handled client-side through `@supabase/supabase-js` (R27). The backend exposes no `/api/auth/*` endpoints.

- **Sign up:** `supabase.auth.signUp({ email, password })`. The minimum password length is 6, Supabase's default. Email confirmation must be turned off in the Supabase project, so sign-up lands straight on `/review` (US-01).
- **Log in with email and password:** `supabase.auth.signInWithPassword({ email, password })`. This is the path QA uses.
- **Sign in with Google:** `supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: '<origin>/auth/callback' } })`. The callback is a client page at `/auth/callback`, owned by the frontend engineer, that uses the browser client to complete the sign-in and then redirects to `/review` (ledger L24). The Bearer-token design stays. The page is reachable while signed out and is exempt from the signed-out redirect. It waits for the session before it routes anywhere, and if the sign-in doesn't complete it shows a failure state reading "Sign-in didn't complete. Try again." with a link to `/login` (S9). It is part of the sign-in flow, not a data endpoint. It needs a Google OAuth client set up in the Supabase project. QA can't automate it, so it ships as untested with a click-through item for the user.
- **Log out:** `supabase.auth.signOut()`, then redirect to `/login`.
- **No landing page (L21):** `/` redirects to `/login` when signed out and to `/review` when signed in. Product pages are `/review` and `/ledger`, not `/app/*`. This overrides the kit's frontend defaults.
- **Where the clients live (note N4):** the browser Supabase client and the API client are in `app/lib/client.js`, owned by the frontend engineer. Root `lib/` is the backend's.

Every endpoint below is protected. The client sends the Supabase session access token as `Authorization: Bearer <token>`. Route handlers verify it against the project's JWKS (`{NEXT_PUBLIC_SUPABASE_URL}/auth/v1/.well-known/jwks.json`, algorithms `RS256` and `ES256`; this project signs with an ES256 key, L7). A missing, invalid or expired token returns exactly this, on every route (S1):

```json
401 { "error": "not_signed_in", "message": "You are not signed in." }
```

Every record is scoped to the signed-in user by `user_id`. List endpoints return only that user's records. Every get, write and action checks ownership first, and another user's record returns `404 not_found` (never `403`, so its existence isn't revealed). The server uses the Supabase secret key for database access, in route handlers and scripts only, and never sends it to the browser (L8). The secret key bypasses Row Level Security, so every query must filter by `user_id` explicitly. Row Level Security is still turned on for every table, with no policies, so the browser's publishable key can't read or write any table directly.

## Base URL

Same-origin `/api`, served by the one Next.js app at `http://localhost:3000` (`npm run dev`). The origin is never hard-coded: code that needs it reads `NEXT_PUBLIC_SITE_URL`, and the Google sign-in redirect uses the current origin (decisions.md, "Runs locally, built deploy-ready"). There is no separate API host or port. Route handlers live under `app/api/*/route.js` and run on the Node.js runtime (`export const runtime = 'nodejs'`), because PDF reading and file hashing need Node APIs. The Next.js project root is the repo root (L2), so every path in this file (`app/`, `lib/`, `evals/`, `scripts/`, `migrations/`, `tests/`) is relative to it.

## Environment

The app reads eight environment variables, all listed in `.env.example` (L5): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `DATABASE_URL`, `ANTHROPIC_API_KEY`, `NEXT_PUBLIC_SITE_URL`, `APP_TIME_ZONE` and `DEMO_USER_PASSWORD`. The browser sees only the three `NEXT_PUBLIC_*` names. No agent opens, prints or copies `.env` (L35): Next.js loads it for the app, and every standalone script runs as `node --env-file=.env <script>` (note N1; see "Scripts").

"Today", and the export date in file names, are computed in `APP_TIME_ZONE`, which defaults to `America/New_York` (L19). Stored timestamps stay in UTC.

## Entities

- `Category`: one of the fixed 21 Schedule C categories (R35). Read-only.
- `Card`: a credit card, known by its last four digits, with its saved finance-charge answer (R36). Created by the server the first time a statement from that card is read.
- `Statement`: one uploaded statement PDF, with its card, period, file hash, reading status, check results (R29, R31), missed lines and deleted rows. A statement with nothing posted can be discarded, which is a status change, not a delete (the note under R11).
- `ReviewRow`: a transaction waiting in the Review queue, read from a statement or added by hand.
- `VendorRule`: a vendor's saved category, or its Varies state (R8–R10). Changed only as a side effect of Review choices and posting.
- `LedgerRow`: a posted row (R12). It can be edited with a reason and voided, and never deleted (R22).
- `AuditLogEntry`: one append-only record of an edit, a void or a "confirm import anyway" (R18, R19). Written only by the server. Never updated or deleted.

Two sub-records travel inside `Statement` and are not addressed on their own:

- `MissedLine`: a statement line the R31 check found with no matching row.
- `DeletedRow`: a Review row the user deleted, kept with its original values on the statement's record (US-08).

### Field reference

**Category**

```json
{ "id": "travel", "name": "Travel", "schedule_c_line": "24a", "label": "Travel (line 24a)" }
```

The 21 ids, in R35 order: `advertising`, `parking_and_tolls`, `commissions_and_fees`, `contract_labor`, `insurance_other_than_health`, `interest_other`, `legal_and_professional_services`, `office_expense`, `rent_or_lease_equipment`, `rent_or_lease_other_business_property`, `repairs_and_maintenance`, `supplies`, `taxes_and_licenses`, `travel`, `deductible_meals`, `utilities`, `software_and_subscriptions`, `education_and_training`, `dues_and_memberships`, `bank_and_card_fees`, `books_and_publications`. Rows store `category_id`. The app and `evals/categories.json` read the same list. Personal and Transfer are exclusions, never categories.

**Card**

```json
{ "last4": "4821", "finance_charge_answer": "yes", "answered_at": "2026-02-03T14:12:09Z", "created_at": "2026-02-03T14:11:40Z" }
```

`finance_charge_answer` is `"yes"`, `"no"` or `null` (not asked yet). Once set, it can't change in this build (R36, decisions.md).

**ReviewRow**

```json
{
  "id": "6f1c2a9e-3b7d-4e21-9a0c-5d8e7f6a1b23",
  "statement_id": "b2e4c6d8-1a3f-4b5c-8d7e-9f0a1b2c3d4e",
  "statement_line": { "page": 1, "line": 7, "raw_description": "ZOOM.US 888-799-9666 CA" },
  "added_by_hand": false,
  "date": "2026-01-09",
  "amount": 15.99,
  "direction": "charge",
  "statement_component": "purchase",
  "vendor": "Zoom",
  "category_id": "software_and_subscriptions",
  "category_source": "RULE",
  "category_changed_pending_choice": false,
  "rule_choice": null,
  "business_purpose": "",
  "exclusion": null,
  "finance_charge": false,
  "finance_charge_kind": null,
  "differs_from_statement": false,
  "possibly_invented": false,
  "original": { "date": "2026-01-09", "amount": 15.99, "direction": "charge", "vendor": "Zoom", "category_id": "software_and_subscriptions" },
  "can_post": false,
  "blocked_reasons": ["no_business_purpose"],
  "created_at": "2026-02-03T14:12:31Z",
  "updated_at": "2026-02-03T14:12:31Z"
}
```

- `amount` is signed: charges positive, credits (payments, refunds, reversals) negative (R34). `direction` is `"charge"` or `"credit"` and always agrees with the sign.
- `statement_line` holds the page, the line and the original text of the statement line behind the row. `line` is the nth transaction on its page, starting at 1, and a transaction split across a page break carries the page where it starts (L31). A row added by hand from a missed line (`from_missed_line_id`) stores that line's page, line and original text as its `statement_line`, and stays `added_by_hand: true`. A row added by hand with no missed line behind it has `statement_line: null`, and the UI shows "added by hand" in its place (decision D5, the note under R12).
- `statement_component` is `"purchase"`, `"payment"`, `"credit"`, `"fee"` or `"interest"` (decision D4). It is set when the row is created and never changes: no endpoint accepts it. Extraction sets it from the statement. A row added by hand takes it from what the user enters: a charge is a `"purchase"`, a credit is a `"credit"`. The R29 figures are computed from it. `exclusion` plays no part in that check.
- `rule_choice` is `"update_rule"`, `"just_this_once"`, `"vendor_varies"` or `null`. It holds the choice the user last made for this row's hand-changed category, so the choice survives a reload (decision D2). Posting reads it.
- `category_source` is `"RULE"`, `"MODEL"`, `"WAITING_ON_CARD"` or `null` (R3, US-06). `null` means the category was picked by hand with **Just this once** or **Vendor varies**, a finance-charge row's category was picked by hand, or there is no category yet (an off-list model suggestion, US-07).
- `exclusion` is `null`, `"personal"` or `"transfer"` (R6).
- `finance_charge_kind` is `"interest"`, `"fee"` or `null`. A credit that reverses interest or a fee is a finance charge of the same kind (R36).
- `original` holds the values as first read (or as first added by hand). The server never changes it.
- `can_post` and `blocked_reasons` are computed by the server on every read. Possible reasons: `no_business_purpose` (R5), `no_category` (US-07), `excluded` (R6), `waiting_on_card_question` (R36), `statement_totals_mismatch` (R29), `import_unverified` (the note under R30). `waiting_on_card_question` is computed from the card's state, not from a marker on the row: a finance-charge row is blocked whenever its card's `finance_charge_answer` is `null`, whatever its `category_source` says (decision D8).

**Statement**

```json
{
  "id": "b2e4c6d8-1a3f-4b5c-8d7e-9f0a1b2c3d4e",
  "file_name": "northgate_jan_2026.pdf",
  "file_hash": "9c1f4e7a2b...e83d",
  "status": "ready",
  "progress": { "pages_read": 2, "pages_total": 2, "rows_found": 24 },
  "error": null,
  "error_code": null,
  "attempt": { "id": "4f6a8c0e-2b4d-4f6a-8c0e-2b4d6f8a0c2e", "started_at": "2026-02-03T14:11:42Z" },
  "issuer": "Northgate Card Services",
  "card": { "last4": "4821", "finance_charge_answer": null },
  "needs_card_answer": true,
  "period_start": "2026-01-01",
  "period_end": "2026-01-31",
  "row_counts": { "in_review": 20, "posted": 0, "deleted": 1, "excluded": 3 },
  "checks": {
    "unverified": false,
    "summary": {
      "status": "mismatch",
      "blocks_posting": true,
      "figures": [
        { "name": "transaction_count", "label": "Transactions", "statement": 24, "extracted": 23, "difference": -1 },
        { "name": "total_charges", "label": "Total charges", "statement": 2184.37, "extracted": 2152.37, "difference": -32.00 },
        { "name": "total_credits", "label": "Total credits", "statement": -1000.00, "extracted": -1000.00, "difference": 0.00 },
        { "name": "new_balance", "label": "Balance equation (new balance)", "statement": 1611.84, "extracted": 1579.84, "difference": -32.00 }
      ],
      "confirmed_at": null
    },
    "lines": {
      "status": "flagged",
      "missed_lines": [
        { "id": "ml_01", "page": 2, "line": 4, "text": "01/22 ADOBE *CREATIVE CLD 800-833-6687 CA 32.00", "date": "2026-01-22", "amount": 32.00 }
      ],
      "possibly_invented_row_ids": []
    }
  },
  "deleted_rows": [
    {
      "id": "0a7d9e3c-5f21-4b8e-a6c4-2e1f9d8b7c60",
      "deleted_at": "2026-02-03T14:20:02Z",
      "statement_line": { "page": 1, "line": 12, "raw_description": "SQ *BLUE BOTTLE COFFEE OAKLAND CA" },
      "date": "2026-01-14",
      "amount": 6.75,
      "direction": "charge",
      "vendor": "Blue Bottle Coffee",
      "category_id": "deductible_meals"
    }
  ],
  "created_at": "2026-02-03T14:11:40Z"
}
```

- `status` is `"uploaded"`, `"reading"`, `"ready"`, `"failed"` or `"discarded"`. `error` holds the failure message when `status` is `"failed"` (R30). A `"discarded"` statement keeps every other field as it was. Its Review rows are kept in the database but leave the queue (US-43).
- `error_code` is `null` unless `status` is `"failed"`. Then it is `"reading_failed"` (a cut-off, unreadable or empty reply), `"duplicate_period"` (a ready statement already covers the same card and period, L17) or `"reading_interrupted"` (L10).
- `attempt` identifies the current read: an id and a start time, set each time extract starts (decision D8). It is `null` before the first read. A statement that has been at `"reading"` for more than 10 minutes counts as failed: every endpoint that meets one first saves it as `status: "failed"`, `error_code: "reading_interrupted"`, `error: "Reading was interrupted. Try again."` (L10). Extract can then be called again, and the statement can be discarded.
- `issuer`, `card`, `period_start`, `period_end` and `checks` are `null` until reading succeeds. The values in these examples are illustrations. The seed statement's real values (issuer, card, period, 15 rows) are in `docs/eval-plan.md` under case C09.
- `row_counts`: `in_review` counts live rows with no exclusion. `excluded` counts live rows with one.
- `checks.summary.status` is `"match"`, `"mismatch"`, `"no_summary"` or `"confirmed_anyway"` (R29). `figures` lists every printed figure the statement offers: count, total charges and total credits, then the balance equation and any section subtotals where printed.
- `checks.unverified` is true when nothing could verify the import: the summary check found no summary and the line check could not run (the note under R30, decision D3). It stays true after a confirmation, as a fact about the statement.
- `checks.summary.blocks_posting` is true in two cases only: the summary status is `"mismatch"`, or `checks.unverified` is true and the import hasn't been confirmed. `POST /api/statements/{id}/confirm-import` clears both.
- `checks.lines.status` is `"pass"`, `"flagged"` or `"could_not_run"` (R31). Line-check flags stay visible and never block posting on their own (T4). A missed line or a "possibly invented" row can sit beside a matching summary, or beside no summary at all, and posting stays open. Only a totals mismatch (R29) or an unverified import blocks.
- The UI always shows the summary check's result in the banner: red "Statement totals don't match", green "Statement totals match" (decision D7), grey "No printed summary to check against", "Confirmed despite mismatch", and for an unverified import a red banner reading "This import couldn't be verified" with the same **Confirm import anyway** control, turning to "Confirmed without verification" once confirmed.
- `deleted_rows` show each row's **original** values, not its last edited ones (US-08).

**VendorRule**

```json
{ "id": "e5d4c3b2-a1f0-4e9d-8c7b-6a5f4e3d2c1b", "vendor": "Google Ads", "vendor_key": "google ads", "category_id": "advertising", "varies": false, "updated_at": "2026-02-03T14:31:55Z" }
```

`vendor_key` is the vendor name lowercased, with accents removed, "&" turned into "and", every other punctuation mark turned into a space, runs of spaces collapsed, and the ends trimmed (L16). "Google-Ads" becomes `google ads`. One shared function, `vendorKey` in `lib/vendor-key.js`, computes it for rules and for the eval, which imports it. Rules match on it (R9). Sub-brands the statement prints differently keep separate keys (`google ads`, `google cloud`) and separate rules (R37). A Varies vendor has `varies: true` and `category_id: null` (R10). One rule per `vendor_key` per user.

**LedgerRow**

```json
{
  "id": "6f1c2a9e-3b7d-4e21-9a0c-5d8e7f6a1b23",
  "source": "statement",
  "statement": { "id": "b2e4c6d8-1a3f-4b5c-8d7e-9f0a1b2c3d4e", "card_last4": "4821", "period_start": "2026-01-01", "period_end": "2026-01-31", "file_name": "northgate_jan_2026.pdf" },
  "statement_line": { "page": 1, "line": 7, "raw_description": "ZOOM.US 888-799-9666 CA" },
  "added_by_hand": false,
  "date": "2026-01-09",
  "amount": 15.99,
  "direction": "charge",
  "statement_component": "purchase",
  "vendor": "Zoom",
  "category_id": "software_and_subscriptions",
  "business_purpose": "Client calls with Halvorsen Logistics",
  "notes": null,
  "amount_at_posting": 15.99,
  "differs_from_statement": false,
  "void": false,
  "voided_at": null,
  "posted_at": "2026-02-03T14:40:12Z",
  "updated_at": "2026-02-03T14:40:12Z"
}
```

- A ledger row's `id` is the id of the Review row it was posted from.
- `amount_at_posting` is the row's signed amount at the moment it posted. It is set once and never changed, by any endpoint, and a trigger in the migration refuses any change to it once set (L14). It's what the R29 check counts for this row (the note under R29). For that check a posted row's direction comes from the sign of `amount_at_posting`, never from the live `direction` (decision D4).
- `statement_component` is copied from the Review row at posting and never changes. No endpoint edits it (decision D4).
- `source` is `"statement"` on every row in this build. `statement` and `statement_line` are nullable in the database, so cash entry can be added in a refinement without changing a column (decisions.md). The app still sets `statement` on every row it posts (R12). A row added by hand to fix a missed line keeps that line's page, line and original text in `statement_line`, with `added_by_hand: true`. `statement_line` is `null` only for a row added by hand with no statement line behind it (decision D5).
- `notes` is free text, separate from `business_purpose`. The ledger's Notes column shows both (R13).

**AuditLogEntry**

```json
{
  "id": "7b9d1f3a-5c7e-4a2b-9d6f-8e0a2c4b6d81",
  "created_at": "2026-02-14T10:05:33Z",
  "who": "demo@example.com",
  "action": "edit",
  "ledger_row_id": "c3a1e5f7-9b2d-4c6e-8a0f-1d3b5e7f9a2c",
  "statement_id": null,
  "field": "category_id",
  "old_value": "office_expense",
  "new_value": "software_and_subscriptions",
  "reason": "Annual license, not supplies",
  "details": null
}
```

- `action` is `"edit"`, `"void"`, `"confirm_import"` or `"discard_statement"`.
- `who` is the signed-in user's email, copied in when the entry is written, so later changes to the account never change history.
- An edit writes one entry per changed field (R18). A void writes one entry with `field: "void"`, `old_value: "false"`, `new_value: "true"`. A confirm writes one entry with `ledger_row_id: null`, the `statement_id`, `field: "summary_check"`, `old_value: "mismatch"` (or `"unverified"` for an import nothing could verify), `new_value: "confirmed_anyway"`, the reason, and the differing figures in `details` (for an unverified import, `details` records both check statuses). A discard writes one entry with `ledger_row_id: null`, the `statement_id`, `field: "status"`, `old_value` set to the statement's status before the discard (usually `"ready"`), `new_value: "discarded"`, and the reason.
- Values are stored as text. Amounts are written as `"240.00"`, dates as `"2026-01-09"`.

## Endpoints

### Categories

#### GET /api/categories

**Purpose:** List the fixed 21 categories for every category picker (R35, US-07).
**Auth:** required
**Request body:** none
**Response:** `200`

```json
{ "categories": [
  { "id": "advertising", "name": "Advertising", "schedule_c_line": "8", "label": "Advertising (line 8)" },
  { "id": "parking_and_tolls", "name": "Parking and tolls", "schedule_c_line": "9", "label": "Parking and tolls (line 9)" },
  { "id": "books_and_publications", "name": "Books and publications", "schedule_c_line": "27b", "label": "Books and publications (line 27b, other expenses)" }
] }
```

(Abbreviated. The real response has all 21, in R35 order.)
**Notes:** Read-only. There is no create, update or delete for categories in this build, because editable categories are excluded in `docs/scope.md`.

### Cards

#### GET /api/cards

**Purpose:** List the user's cards and their finance-charge answers (R36).
**Auth:** required
**Request body:** none
**Response:** `200`

```json
{ "cards": [
  { "last4": "4821", "finance_charge_answer": "yes", "answered_at": "2026-02-03T14:12:09Z", "created_at": "2026-02-03T14:11:40Z" },
  { "last4": "7730", "finance_charge_answer": "no", "answered_at": "2026-03-05T09:02:47Z", "created_at": "2026-03-05T09:01:58Z" }
] }
```

**Notes:** Cards are created by the server when a statement from a new card is read (`POST /api/statements/{id}/extract`). There is no create or delete endpoint, and no way to change an answer once given (US-42 is deferred).

#### POST /api/cards/{last4}/finance-charge-answer

**Purpose:** Answer, once, whether finance charges on this card are a business expense (R36, US-30).
**Auth:** required
**Request body:**

```json
{ "answer": "yes" }
```

**Response:** `201` with the card, plus how many waiting Review rows were updated.

```json
{ "card": { "last4": "4821", "finance_charge_answer": "yes", "answered_at": "2026-02-03T14:12:09Z", "created_at": "2026-02-03T14:11:40Z" }, "rows_updated": 2 }
```

**Error responses:**
- `400 { "error": "invalid_answer", "message": "Answer must be yes or no." }`
- `404 { "error": "not_found", "message": "No card ending 4821." }`
- `409 { "error": "already_answered", "message": "Card ending 4821 already has an answer, and it can't be changed in this build." }`

**Notes:** Saving the answer updates every Review row from this card with `category_source: "WAITING_ON_CARD"`:
- **yes:** interest rows get `category_id: "interest_other"`, fee rows get `"bank_and_card_fees"`, both with `category_source: "RULE"`, ahead of any vendor rule.
- **no:** the rows keep `category_id: null`, get `exclusion: "personal"` and `category_source: null`.

Later statements from the same card apply the saved answer during reading and never ask again.

**An answer that arrives during a read (decision D8).** A read takes a snapshot of the card's answer when it starts. If the user answers in another tab before the read ends, the snapshot is stale. So the read's final save rechecks the card's saved answer inside its own transaction and applies it to the new finance-charge rows, by the two rules above. The answer and the final save take the same lock on the card, so both orders give the same rows. The posting block reads the card's state, not a marker on the row: a finance-charge row can't post while its card's answer is `null`, even if its category was picked by hand first.

### Statements

Uploading is two calls. `POST /api/statements` stores the file and checks the file hash. `POST /api/statements/{id}/extract` reads it. While the extract call runs, the client polls `GET /api/statements/{id}` about every 2 seconds for `progress` (US-31). The client learns every outcome by polling, including a card-and-period duplicate (note N7). It does not use the extract call's response body.

The client tells attempts apart while polling: it remembers the statement's `attempt.id` from before it called extract, and treats a `"failed"` status as the new attempt's result only once `attempt.id` has changed. If no new attempt has started 15 seconds after it called extract, it stops waiting and shows the statement in the list above the queue with a **Try again** button (S5, US-05). On page load, `/review` reads `GET /api/statements` and resumes polling for any statement at `"reading"`, and lists any at `"uploaded"` or `"failed"`.

#### POST /api/statements

**Purpose:** Upload a statement PDF (R1) and refuse a file already imported (R11).
**Auth:** required
**Request body:** `multipart/form-data` with one field, `file` (the PDF, at most 10 MB).
**Response:** `201` with the new statement, `status: "uploaded"`.

```json
{ "id": "b2e4c6d8-1a3f-4b5c-8d7e-9f0a1b2c3d4e", "file_name": "northgate_jan_2026.pdf", "file_hash": "9c1f4e7a2b...e83d", "status": "uploaded", "progress": null, "error": null, "error_code": null, "attempt": null, "issuer": null, "card": null, "needs_card_answer": false, "period_start": null, "period_end": null, "row_counts": { "in_review": 0, "posted": 0, "deleted": 0, "excluded": 0 }, "checks": null, "deleted_rows": [], "created_at": "2026-02-03T14:11:40Z" }
```

**Error responses:**
- `400 { "error": "not_a_pdf", "message": "Please upload a PDF statement." }` (US-05)
- `400 { "error": "too_many_pages", "message": "This PDF has more than 100 pages. QuickBucks reads statements of up to 100 pages." }` (S3)
- `409 { "error": "duplicate_statement", "message": "This statement was already imported." }` (US-15)
- `413 { "error": "file_too_large", "message": "Statements must be 10 MB or smaller." }`

**Notes:**
- The server checks the PDF's first bytes (`%PDF`), not just the file name.
- The hash is SHA-256 of the file's bytes, so a renamed copy is still caught.
- Code counts the PDF's physical pages at upload. More than 100 is refused with `too_many_pages`, and nothing is stored (S3). The count is saved as `progress.pages_total` and used again by the read (see "All or nothing" under extract).
- The duplicate check counts only statements with `status: "ready"`, and only the signed-in user's: the same file uploaded by another user is a new statement (note N6). Discarded statements are ignored (the note under R11), so a discarded file can be uploaded again as a new statement. If the same file matches one of the user's statements still at `"uploaded"`, `"reading"` or `"failed"`, the server returns `200` with that existing statement, so the client retries extract or resumes polling and no second record is made (L10).
- Uniqueness is a partial unique index on `(user_id, file_hash)` that leaves discarded statements out. Two uploads of identical bytes at the same moment can both pass the lookup. The one that loses the insert doesn't fail: it removes only the file it just stored, rereads the winner, and answers by the winner's status as above (decision D8).
- The file is stored in a private Supabase Storage bucket, `statements`, at a path built from the user's id and the statement's own id (`<user_id>/<statement_id>.pdf`), never from the file name. Two files with the same name never collide, and a second user's upload can't overwrite the first's (decision D8).
- The 10 MB check runs after the body is read. That is fine locally and is noted for a deploy.

#### POST /api/statements/{id}/extract

**Purpose:** Read the statement with Claude (`claude-sonnet-5-5`), run the R29 and R31 checks, apply vendor rules and the card's answer, and fill the Review queue (R1, R2, R3, R9, R29, R30, R31, R34, R36, R37).
**Auth:** required
**Request body:** none
**Response:** `200` with the full statement record, `status: "ready"` (see the Statement field reference). The Review rows are fetched with `GET /api/review-rows?statement_id=...`.
**Error responses:**
- `404 { "error": "not_found", "message": "No such statement." }`
- `409 { "error": "duplicate_statement", "message": "This statement was already imported." }`: a ready statement already covers the same card and period (R11). Discarded statements don't count. The record and its file are kept (L17): the statement is left at `status: "failed"` with `error_code: "duplicate_period"` and an `error` that names the statement already imported, for example "This statement was already imported (card ending 4821, 2026-11-01 to 2026-11-30)." No rows are saved. The client learns this by polling, and the record can be discarded (note N7).
- `409 { "error": "already_read", "message": "This statement has already been read." }`: the status is `"ready"`.
- `409 { "error": "reading_in_progress", "message": "This statement is being read." }`: the status is `"reading"` and the current attempt started less than 10 minutes ago. An older one counts as failed, and this call starts a new attempt (L10).
- `409 { "error": "statement_discarded", "message": "This statement was discarded." }`: the status is `"discarded"`.
- `502 { "error": "reading_failed", "message": "Reading failed for northgate_jan_2026.pdf: the model's reply was cut off on pages 4-6. No rows were imported." }`: the statement is left at `status: "failed"` with this message in `error`, and no rows are saved (R30).

**Notes:**
- **All or nothing (R30).** A long statement is read in pieces (by page range). If any piece is cut off, unreadable or empty when the page has transactions, the whole read fails, and no partial list is ever saved. Rows are collected in memory and written once, by the final save. The client may call extract again on a failed statement.
- **How the pieces are joined (L11).** The whole PDF is attached to each call. Each call asks only for the rows whose first line starts in its page range. Every row is keyed by page and line, and rows are never de-duplicated by value, so two identical charges on one day stay two rows.
- **Every page is accounted for (L12, decision D3).** Code counts the PDF's physical pages. For every one of them, the model must return either rows or the explicit marker "no transactions on this page". A page with neither fails the whole read. The model's marker alone doesn't prove completeness: R29's count and totals are the backstop, R31 is the second, and an import neither could check is flagged as unverified.
- **Reading the reply (L13, note N9).** `stop_reason: "end_turn"` is the only complete reply. Any other stop reason, including `max_tokens`, `refusal` and `model_context_window_exceeded`, or a reply that doesn't parse, fails the whole read. A rate-limit reply (429) is not a reading failure: retry with backoff first. The current API facts are under "Extraction module".
- **Attempts (decision D8).** Each call that starts a read gives the statement a new `attempt` (an id and a start time). Progress writes, the failure write and the final save succeed only if their attempt is still the statement's current one and the status is still `"reading"`. A read that wakes up late, after a retry or a discard replaced it, changes nothing.
- **Order of work:** first read the card's last four digits and the period, as its own step (`readStatementHeader` in the extraction module), then refuse a duplicate before reading any row. A known duplicate makes zero row-reading calls (S11). Then read the rows, reusing that header result. Apply vendor rules (R9). Then make the category call: Claude is asked to categorize every non-finance row whose vendor has no category rule, and that includes a vendor marked Varies, because R10 requires a fresh MODEL suggestion for it (decision D1, L15 as amended). Then apply the card's answer (R36), then run the checks.
- **The final save (L9, decision D8).** One Postgres function, called through `rpc`, in one transaction: it confirms the attempt is current, creates the card if it is new, rechecks the card's saved answer and applies it to the finance-charge rows, inserts the rows, and sets `status: "ready"`. A unique index on `(user_id, card_last4, period_start, period_end)` for ready statements backs the early duplicate check: if two different PDFs for the same card and period are read at once, the second final save hits the index, rolls back its rows, and the statement is saved as `"failed"` with `error_code: "duplicate_period"`. Discarding the winner frees the period.
- **Vendor names (R9, R37):** the prompt includes the user's saved vendor names so the model reuses them. Sub-brands printed differently stay separate vendors.
- **Categories (R35, US-07):** a model suggestion not on the list of 21 leaves `category_id: null` and `category_source: null`.
- **Pre-marks (R6, R35):** card payments arrive with `exclusion: "transfer"`, gas and car-repair charges with `exclusion: "personal"`.
- **New card (R36):** if the card's last four digits are new, the server creates the card with `finance_charge_answer: null`, sets `needs_card_answer: true`, and gives every finance-charge row `category_id: null` and `category_source: "WAITING_ON_CARD"`.
- **Checks (R29, R31):** computed in code, never by the model. A statement with no text layer gets `checks.lines.status: "could_not_run"`. A statement with no printed summary gets `checks.summary.status: "no_summary"`.
- **Runtime:** this call can take one to two minutes on a 160-row statement. At MVP it runs synchronously, because the app runs locally (decisions.md, "Runs locally, built deploy-ready"). Keep it replaceable: the handler writes progress, the result and any failure to the statement record, and the client learns the outcome by polling `GET /api/statements/{id}`, not from this call's response body. A deploy can then move the work to a background job without changing the client or any other endpoint.
- **Shared code:** the handler calls the extraction module described under "Extraction module" below. `evals/run.js` calls the same module.

#### GET /api/statements

**Purpose:** List the user's statements, newest first (US-33).
**Auth:** required
**Request body:** none
**Response:** `200`

```json
{ "statements": [
  { "id": "b2e4c6d8-1a3f-4b5c-8d7e-9f0a1b2c3d4e", "file_name": "northgate_jan_2026.pdf", "status": "ready", "error": null, "error_code": null, "attempt": { "id": "4f6a8c0e-2b4d-4f6a-8c0e-2b4d6f8a0c2e", "started_at": "2026-02-03T14:11:42Z" }, "card": { "last4": "4821", "finance_charge_answer": "yes" }, "needs_card_answer": false, "period_start": "2026-01-01", "period_end": "2026-01-31", "row_counts": { "in_review": 0, "posted": 21, "deleted": 1, "excluded": 3 }, "summary_check_status": "match", "line_check_status": "pass", "created_at": "2026-02-03T14:11:40Z" }
] }
```

**Notes:** List items are a short form. `GET /api/statements/{id}` returns the full record. Discarded statements are listed with `status: "discarded"`, so the record of what was set aside stays visible. The list is also how `/review` recovers a statement that has no Review rows to anchor it: one at `"uploaded"` (uploaded but never read), `"failed"` or `"reading"`. `error`, `error_code` and `attempt` are in the short form for that reason (S5, US-05).

#### GET /api/statements/{id}

**Purpose:** Get one statement's full record: reading progress, check results, missed lines and deleted rows (R29, R31, US-08, US-31).
**Auth:** required
**Request body:** none
**Response:** `200` with the full Statement (see the field reference).
**Error responses:** `404 not_found`
**Notes:** `checks` is recomputed from the statement's current rows on every read, so a fix in Review clears the banner (US-11). After any Review edit, add or delete, the client fetches this again to refresh the banner.
- The "extracted" side of each R29 figure counts this statement's rows still in Review at their current values, and its posted rows at `amount_at_posting`, including void rows (the note under R29). Excluded rows count too, because the statement's own figures include payments. Deleted rows are not counted.
- Which figure a row counts in comes from its `statement_component`, which never changes, by the table in `docs/eval-plan.md` ("What each printed figure includes"). `exclusion` plays no part: un-marking a Transfer changes no figure. A posted row's direction for this check is the sign of `amount_at_posting`, never the live `direction`, so a later sign change in the ledger moves nothing (decision D4). Sums are done in integer cents.
- Because posted rows count at `amount_at_posting`, `PATCH /api/ledger-rows/{id}` and `POST /api/ledger-rows/{id}/void` never change a statement's check status, and never block that statement's remaining Review rows. The audit log records those changes.
- The R31 match is by page and line first, using the stored `statement_line`, then by content (date, amount and description) for rows that have none (decision D5). A row added by hand from a missed line carries that line's page and line, so it clears exactly that missed line, even when an identical charge sits beside it and after its vendor is cleaned up.
- Missed-line ids are derived from page and line, so they stay the same when other missed lines are fixed. The text lines the check reads are saved on the statement when it is read; the check doesn't download and re-parse the PDF on every poll.

#### GET /api/statements/{id}/file

**Purpose:** Get a link to the original PDF, for the **Open statement** button (R12, US-16).
**Auth:** required
**Request body:** none
**Response:** `200`

```json
{ "url": "https://abcd1234.supabase.co/storage/v1/object/sign/statements/...", "expires_at": "2026-02-14T10:15:33Z" }
```

**Error responses:** `404 not_found`
**Notes:** A Supabase Storage signed URL valid for 10 minutes. The client opens it in a new tab.

#### POST /api/statements/{id}/confirm-import

**Purpose:** Unlock posting on a statement whose figures don't match, and log the decision (R29, US-11).
**Auth:** required
**Request body:**

```json
{ "reason": "Statement double-counts the Jan 22 Adobe charge in its total; rows are correct" }
```

**Response:** `200` with the full statement, now with `checks.summary.status: "confirmed_anyway"`, `blocks_posting: false` and `confirmed_at` set.
**Error responses:**
- `400 { "error": "reason_required", "message": "Add a one-line reason for confirming this import." }`
- `404 not_found`
- `409 { "error": "nothing_to_confirm", "message": "This statement's totals already match." }`: the summary status isn't `"mismatch"` and the import isn't unverified.

**Notes:** `reason` is required (R29), like every ledger edit and void (R17). A reason of only spaces counts as empty. The server writes one audit-log entry (`action: "confirm_import"`) whose `details` lists the figures that differed. A confirmation can't be undone. Later fixes to rows still show the current figures in `checks.summary.figures`, and the status stays `"confirmed_anyway"`.

The same call confirms an unverified import (decision D3): the reason is required in the same way, and the audit entry's `old_value` is `"unverified"`.

Confirming is one Postgres function called through `rpc` (S2, L9 as amended). In one transaction it locks the statement, recomputes the figures, writes the audit entry, and sets the status. If the audit write fails, the status doesn't change and posting stays blocked.

#### POST /api/statements/{id}/discard

**Purpose:** Discard a statement that has no posted rows, so a corrected copy can be uploaded (the note under R11, US-43).
**Auth:** required
**Request body:**

```json
{ "reason": "Read with the wrong period; re-uploading the corrected file" }
```

**Response:** `200` with the full statement, now with `status: "discarded"`.
**Error responses:**
- `400 { "error": "reason_required", "message": "Add a one-line reason for discarding this statement." }`
- `404 not_found`
- `409 { "error": "has_posted_rows", "message": "This statement has posted rows and can't be discarded." }`
- `409 { "error": "already_discarded", "message": "This statement is already discarded." }`
- `409 { "error": "reading_in_progress", "message": "This statement is being read." }`

**Notes:**
- Nothing is deleted. The statement record, its stored PDF and its Review rows stay in the database. The rows leave the queue: `GET /api/review-rows` no longer returns them, and the other Review-row endpoints treat them as `404 not_found`.
- The rows are **not** added to `deleted_rows`, which lists only rows deleted one by one in Review.
- The server writes one audit-log entry: `action: "discard_statement"`, `ledger_row_id: null`, the `statement_id`, `field: "status"`, `old_value` set to the status before the discard, `new_value: "discarded"`, and the reason.
- A discarded statement no longer counts in either duplicate check (R11).
- A card created by this statement, and any finance-charge answer given for it, stay as they are (R36).
- A discard can't be undone. The fix is to upload the statement again.
- A statement at `"uploaded"` or `"failed"` can be discarded, including one that failed as a card-and-period duplicate (L17). One at `"reading"` can be discarded once its attempt is more than 10 minutes old (L10).
- Discard is one Postgres function called through `rpc` (L9). It locks the statement, rechecks that no row has posted, writes the audit entry and sets the status, in one transaction.

There is no update or delete endpoint for statements. A statement changes only through reading, the card answer, the confirmation and the discard. A discard is a status change, not a delete. The record must stay as the source for every posted row's link (R12) and for the audit log's entries about it.

### Review rows

Nothing in this section writes an audit-log entry (R7).

#### GET /api/review-rows

**Purpose:** List the Review queue (R2, R3, US-06).
**Auth:** required
**Query:** `statement_id` (optional, one statement), `flagged=true` (optional, US-34: rows with `possibly_invented`, `no_business_purpose` or `waiting_on_card_question`)
**Response:** `200`

```json
{ "rows": [
  { "id": "6f1c2a9e-3b7d-4e21-9a0c-5d8e7f6a1b23", "statement_id": "b2e4c6d8-1a3f-4b5c-8d7e-9f0a1b2c3d4e", "statement_line": { "page": 1, "line": 7, "raw_description": "ZOOM.US 888-799-9666 CA" }, "added_by_hand": false, "date": "2026-01-09", "amount": 15.99, "direction": "charge", "statement_component": "purchase", "vendor": "Zoom", "category_id": "software_and_subscriptions", "category_source": "RULE", "category_changed_pending_choice": false, "rule_choice": null, "business_purpose": "", "exclusion": null, "finance_charge": false, "finance_charge_kind": null, "differs_from_statement": false, "possibly_invented": false, "original": { "date": "2026-01-09", "amount": 15.99, "direction": "charge", "vendor": "Zoom", "category_id": "software_and_subscriptions" }, "can_post": false, "blocked_reasons": ["no_business_purpose"], "created_at": "2026-02-03T14:12:31Z", "updated_at": "2026-02-03T14:12:31Z" },
  { "id": "1d2e3f4a-5b6c-4d7e-8f9a-0b1c2d3e4f5a", "statement_id": "b2e4c6d8-1a3f-4b5c-8d7e-9f0a1b2c3d4e", "statement_line": { "page": 1, "line": 3, "raw_description": "PAYMENT THANK YOU WEB" }, "added_by_hand": false, "date": "2026-01-05", "amount": -1000.00, "direction": "credit", "statement_component": "payment", "vendor": "Card payment", "category_id": null, "category_source": null, "category_changed_pending_choice": false, "rule_choice": null, "business_purpose": "", "exclusion": "transfer", "finance_charge": false, "finance_charge_kind": null, "differs_from_statement": false, "possibly_invented": false, "original": { "date": "2026-01-05", "amount": -1000.00, "direction": "credit", "vendor": "Card payment", "category_id": null }, "can_post": false, "blocked_reasons": ["excluded"], "created_at": "2026-02-03T14:12:31Z", "updated_at": "2026-02-03T14:12:31Z" }
] }
```

**Notes:** Sorted by statement, then page and line, with rows added by hand last. Excluded rows stay in this list, marked, and never post (PRD open question 2, default). Rows from a discarded statement are never returned (US-43). Missed lines are on the statement record, not in this list.

#### GET /api/review-rows/{id}

**Purpose:** Get one Review row.
**Auth:** required
**Response:** `200` with the ReviewRow.
**Error responses:** `404 not_found`

#### POST /api/review-rows

**Purpose:** Add a row by hand to a statement in Review, for example from a missed line (US-08, US-12).
**Auth:** required
**Request body:**

```json
{ "statement_id": "b2e4c6d8-1a3f-4b5c-8d7e-9f0a1b2c3d4e", "date": "2026-01-22", "amount": 32.00, "direction": "charge", "vendor": "Adobe", "from_missed_line_id": "ml_01" }
```

**Response:** `201` with the new ReviewRow: `added_by_hand: true`, `category_source: null`, and its category filled from the vendor's rule if one exists (marked `"RULE"`), otherwise `null`. With `from_missed_line_id`, `statement_line` holds that missed line's page, line and original text. Without it, `statement_line` is `null` (decision D5). `statement_component` is `"purchase"` for a charge and `"credit"` for a credit (decision D4).
**Error responses:**
- `400 { "error": "invalid_row", "message": "Date, amount, direction and vendor are required." }`
- `400 { "error": "sign_mismatch", "message": "A charge must have a positive amount and a credit a negative one." }`
- `404 not_found` (no such statement)
- `409 { "error": "statement_not_ready", "message": "Rows can be added only after the statement has been read." }`

**Notes:** `from_missed_line_id` is optional. The **Add row** button on a missed line sends it, with the date, amount and description the line check pulled from the text. The server doesn't call the model for a row added by hand. An unknown `from_missed_line_id` returns `400 invalid_row`.

#### PATCH /api/review-rows/{id}

**Purpose:** Edit a Review row: vendor, category and its rule choice, amount, date, business purpose or exclusion (R4, R5, R6, R10, R21, US-08, US-14).
**Auth:** required
**Request body:** any subset of these fields.

```json
{ "category_id": "supplies", "rule_choice": "just_this_once" }
```

| Field | Notes |
|-------|-------|
| `vendor` | Text, not blank |
| `category_id` | One of the 21 ids, or `null` |
| `rule_choice` | `"update_rule"`, `"just_this_once"` or `"vendor_varies"` (R10). Saved on the row. See below |
| `amount` | Signed number. Any change sets `differs_from_statement: true` (R21) |
| `direction` | Optional with `amount`. If omitted, it is taken from the sign |
| `date` | `YYYY-MM-DD` |
| `business_purpose` | Text. Only spaces counts as empty (US-09) |
| `exclusion` | `null`, `"personal"` or `"transfer"` |

**Response:** `200` with the updated ReviewRow.
**Error responses:**
- `400 { "error": "invalid_category", "message": "That isn't one of the 21 categories." }`
- `400 { "error": "sign_mismatch", "message": "A charge must have a positive amount and a credit a negative one." }`
- `400 { "error": "rule_choice_not_allowed", "message": "Finance-charge rows don't use vendor rules." }`
- `400 { "error": "no_category_change", "message": "Choose a different category before choosing what happens to the rule." }`: `rule_choice` was sent on a row with no hand-changed category.
- `400 { "error": "invalid_row", "message": "Vendor can't be blank." }`: a malformed value. The message names the field: "Vendor can't be blank.", "Date must be YYYY-MM-DD.", "Amount must be a number.", "Direction must be charge or credit.", "Exclusion must be null, personal or transfer.", "Rule choice must be update_rule, just_this_once or vendor_varies." or "Business purpose must be text."
- `404 not_found`

**Notes on the category and its rule (R8, R10, US-14):**
- With `category_id` changed on a row that isn't a finance charge, the server applies `rule_choice`:
  - **`update_rule`:** the vendor's rule now points to the new category, or a new rule is saved. A Varies vendor gets a rule again (`varies: false`). The row's `category_source` becomes `"RULE"`.
  - **`just_this_once`:** only this row changes. The vendor's rule, if any, stays, and no rule is saved. `category_source` becomes `null`.
  - **`vendor_varies`:** the vendor's rule is set to `varies: true, category_id: null`, or created that way. `category_source` becomes `null`.
  - **No `rule_choice`:** the row's category changes, `category_source` becomes `null`, and `category_changed_pending_choice` becomes `true`. The choice is settled at posting (see below), or by a later PATCH with only `rule_choice`.
- The choice is stored in the row's `rule_choice` field, so it survives a reload, and posting honours it (decision D2). A later category change with no `rule_choice` clears the stored choice and sets the pending flag again.
- `statement_component` and `statement_line` can't be changed here.
- Other rows from the same vendor already in Review keep their category. A rule change applies to statements read afterwards.
- On a finance-charge row, a category change touches only that row. It saves no rule, leaves the card's answer alone, and sets `category_source: null` (the R8 and R10 note under R36).
- Changing `vendor` doesn't recategorize the row. If the row later posts and saves a rule, the rule is saved under the new vendor name.
- This endpoint runs as one database function, `qb_update_review_row`, because `update_rule` and `vendor_varies` write two tables.
- No edit here writes an audit-log entry (R7). Edits to `amount` keep `differs_from_statement: true` after posting (R21).

#### DELETE /api/review-rows/{id}

**Purpose:** Delete a row from Review, for example a possibly invented row (US-08).
**Auth:** required
**Request body:** none
**Response:** `204 No Content`
**Error responses:** `404 not_found`
**Notes:** The row leaves the queue, and its **original** values are added to its statement's `deleted_rows`. No audit-log entry is written (R7). This endpoint exists for Review rows only. Posted rows can't be deleted (R22).

#### POST /api/review-rows/{id}/post

**Purpose:** Post one ready row to the ledger with its link to the statement and line (R5, R8, R10, R12, US-16).
**Auth:** required
**Request body:** none
**Response:** `201` with the new LedgerRow (see the field reference). The Review row is gone from the queue.
**Error responses:**
- `404 not_found`
- `422 { "error": "not_ready", "message": "This row can't post yet.", "blocked_reasons": ["no_business_purpose", "statement_totals_mismatch"] }`

**Notes:**
- A row is ready when it has a non-blank business purpose, a category, no exclusion, isn't waiting on the card question, and its statement's summary check doesn't block posting. Nothing from a statement with a `"mismatch"`, or from an unverified import, posts until the totals match or the user confirms the import anyway (PRD open question 3, default; the note under R30). A line-check flag alone never makes a row unready (T4).
- **Settling a pending choice (R10):** if `category_changed_pending_choice` is true, posting counts as **Update rule**, except for a Varies vendor, where it counts as **Just this once** and the vendor stays Varies.
- **Saving a rule on post (R8, decisions.md):** if the row isn't a finance charge and its vendor has no rule and isn't Varies, posting saves a rule from the vendor to the posted category, whether Claude or the user chose it. This step is skipped when the row's stored `rule_choice` is `"just_this_once"`: the user said no rule, so none is saved (the R10 note under R8, decision D2).
- The ledger row copies `statement` from the row's statement, and `statement_line`, `added_by_hand` and `statement_component` from the row, with `source: "statement"`. It keeps `differs_from_statement`, and sets `amount_at_posting` to the row's amount at this moment.
- **One transaction, rechecked inside (L9, decision D8).** Posting is a Postgres function called through `rpc`. It locks the statement, then rechecks the row's readiness and the statement's totals inside the transaction, so a delete or a discard in another tab can't slip between the check and the write. A Review row posts at most once.
- Posting writes no audit-log entry. A row's history starts at posting (US-08, US-22).

#### POST /api/review-rows/post-ready

**Purpose:** Post every ready row at once and report the ones skipped (US-32).
**Auth:** required
**Request body:** optional `{ "statement_id": "b2e4c6d8-1a3f-4b5c-8d7e-9f0a1b2c3d4e" }` to limit it to one statement.
**Response:** `200`

```json
{ "posted": 17, "posted_row_ids": ["c3a1e5f7-9b2d-4c6e-8a0f-1d3b5e7f9a2c"], "skipped": [
  { "review_row_id": "1d2e3f4a-5b6c-4d7e-8f9a-0b1c2d3e4f5a", "blocked_reasons": ["excluded"] },
  { "review_row_id": "8a9b0c1d-2e3f-4a5b-6c7d-8e9f0a1b2c3d", "blocked_reasons": ["no_business_purpose"] }
] }
```

**Notes:** Each row posts by the same rules as `POST /api/review-rows/{id}/post`, including R8 and R10 and the stored `rule_choice`. The post-all function locks each statement, then rechecks row readiness and the totals inside the transaction (decision D8). If it stops partway, the reply still lists exactly what posted and what was skipped.

### Vendor rules

#### GET /api/vendor-rules

**Purpose:** List the user's vendor rules, including Varies vendors (R8–R10, R37).
**Auth:** required
**Request body:** none
**Response:** `200`

```json
{ "rules": [
  { "id": "e5d4c3b2-a1f0-4e9d-8c7b-6a5f4e3d2c1b", "vendor": "Google Ads", "vendor_key": "google ads", "category_id": "advertising", "varies": false, "updated_at": "2026-02-03T14:31:55Z" },
  { "id": "f6e5d4c3-b2a1-4f0e-9d8c-7b6a5f4e3d2c", "vendor": "Google Cloud", "vendor_key": "google cloud", "category_id": "software_and_subscriptions", "varies": false, "updated_at": "2026-02-03T14:32:10Z" },
  { "id": "a7f6e5d4-c3b2-4a1f-8e9d-0c7b6a5f4e3d", "vendor": "Amazon Marketplace", "vendor_key": "amazon marketplace", "category_id": null, "varies": true, "updated_at": "2026-02-03T14:35:41Z" }
] }
```

**Notes:** Read-only. No user story asks for a rules screen. Rules are created, changed and set to Varies only through the Review choices (`PATCH /api/review-rows/{id}` with `rule_choice`) and posting, so there is no create, update or delete endpoint here. QA uses this list to check R8 and R10.

### Ledger

#### GET /api/ledger-rows

**Purpose:** List posted rows for a month tab, the Year tab, or a summary total's drill-down (R13, R15, US-17, US-18).
**Auth:** required
**Query:** exactly one of `month=YYYY-MM` or `year=YYYY`, plus optional `category_id` (drill-down). The client takes the year to open with from `GET /api/ledger/summary`, called with no year.
**Response:** `200`

```json
{ "period": "2026-01", "category_id": null, "rows": [
  { "id": "6f1c2a9e-3b7d-4e21-9a0c-5d8e7f6a1b23", "source": "statement", "statement": { "id": "b2e4c6d8-1a3f-4b5c-8d7e-9f0a1b2c3d4e", "card_last4": "4821", "period_start": "2026-01-01", "period_end": "2026-01-31", "file_name": "northgate_jan_2026.pdf" }, "statement_line": { "page": 1, "line": 7, "raw_description": "ZOOM.US 888-799-9666 CA" }, "added_by_hand": false, "date": "2026-01-09", "amount": 15.99, "direction": "charge", "statement_component": "purchase", "vendor": "Zoom", "category_id": "software_and_subscriptions", "business_purpose": "Client calls with Halvorsen Logistics", "notes": null, "amount_at_posting": 15.99, "differs_from_statement": false, "void": false, "voided_at": null, "posted_at": "2026-02-03T14:40:12Z", "updated_at": "2026-02-03T14:40:12Z" }
], "total": 1184.37 }
```

**Error responses:** `400 { "error": "invalid_period", "message": "Send month=YYYY-MM or year=YYYY." }`
**Notes:** A row belongs to the month of its transaction `date`, not its statement period. Rows are sorted by date, then by posting time. Void rows are included and marked, and `total` leaves them out (R22). Refunds post as negative amounts and reduce totals. Excluded rows never reach the ledger.

#### GET /api/ledger/summary

**Purpose:** The category-by-month grid, with row, column and grand totals (R14, US-18).
**Auth:** required
**Query:** optional `year=YYYY`. With no year, the answer is for the newest year that has posted rows (L18, S6).
**Response:** `200`

```json
{ "year": 2026, "years": [2026, 2025], "months": ["2026-01", "2026-02", "2026-03"], "categories": [
  { "category_id": "software_and_subscriptions", "label": "Software and subscriptions (line 27b, other expenses)", "by_month": { "2026-01": 412.50, "2026-02": 387.10, "2026-03": 640.00 }, "total": 1439.60 },
  { "category_id": "travel", "label": "Travel (line 24a)", "by_month": { "2026-01": 0.00, "2026-02": 1286.40, "2026-03": 0.00 }, "total": 1286.40 }
], "month_totals": { "2026-01": 1184.37, "2026-02": 2911.84, "2026-03": 1702.19 }, "grand_total": 5798.40 }
```

**Notes:** `years` lists every year that has posted rows, newest first, whatever `year` was asked for. The ledger's year choice and the Export panel's year choice are built from it. A posted row counts for `years` and `months` whether or not it is void, because a void row stays visible on its tab (R22).
- **No posted rows at all:** `200 { "year": null, "years": [], "months": [], "categories": [], "month_totals": {}, "grand_total": 0.00 }`. The ledger shows "No posted rows yet".
- **A year whose rows are all void:** the year is in `years` and its months are in `months`, `categories` is empty, each month total is `0.00` and `grand_total` is `0.00`.
- **A date edit across New Year:** years and months are computed from the rows' current dates on every call, so moving a row's date from one year to the other updates both years' answers, and a year left with no rows drops out of `years`.

`months` lists only months that have posted rows. The frontend builds the month tabs from it. `categories` lists only categories with posted rows. Void rows are left out of every figure. Clicking a total calls `GET /api/ledger-rows?month=2026-02&category_id=travel`, and the rows returned add up to that total (R15).

#### GET /api/ledger-rows/{id}

**Purpose:** Open a posted row's detail panel, with its source and full history (R12, R16, R20, US-16, US-22).
**Auth:** required
**Request body:** none
**Response:** `200` with the LedgerRow plus `history`, oldest first.

```json
{ "row": { "id": "c3a1e5f7-9b2d-4c6e-8a0f-1d3b5e7f9a2c", "source": "statement", "statement": { "id": "b2e4c6d8-1a3f-4b5c-8d7e-9f0a1b2c3d4e", "card_last4": "4821", "period_start": "2026-01-01", "period_end": "2026-01-31", "file_name": "northgate_jan_2026.pdf" }, "statement_line": { "page": 1, "line": 18, "raw_description": "JETBRAINS S.R.O. PRAHA" }, "added_by_hand": false, "date": "2026-01-27", "amount": 240.00, "direction": "charge", "statement_component": "purchase", "vendor": "JetBrains", "category_id": "software_and_subscriptions", "business_purpose": "IDE license for client development work", "notes": null, "amount_at_posting": 240.00, "differs_from_statement": false, "void": false, "voided_at": null, "posted_at": "2026-02-03T14:40:12Z", "updated_at": "2026-02-14T10:05:33Z" },
  "history": [
    { "id": "7b9d1f3a-5c7e-4a2b-9d6f-8e0a2c4b6d81", "created_at": "2026-02-14T10:05:33Z", "who": "demo@example.com", "action": "edit", "ledger_row_id": "c3a1e5f7-9b2d-4c6e-8a0f-1d3b5e7f9a2c", "statement_id": null, "field": "category_id", "old_value": "office_expense", "new_value": "software_and_subscriptions", "reason": "Annual license, not supplies", "details": null }
  ] }
```

**Error responses:** `404 not_found`
**Notes:** An empty `history` means "No changes since posting" (US-22).

#### PATCH /api/ledger-rows/{id}

**Purpose:** Edit any field of a posted row, with a required one-line reason, logging one entry per changed field (R16, R17, R18, R21).
**Auth:** required
**Request body:**

```json
{ "changes": { "category_id": "software_and_subscriptions" }, "reason": "Annual license, not supplies" }
```

Editable fields in `changes`: `date`, `vendor`, `category_id`, `amount` (with optional `direction`), `business_purpose`, `notes`.
**Response:** `200` with the same shape as `GET /api/ledger-rows/{id}`, so the panel shows the new history at once.
**Error responses:**
- `400 { "error": "reason_required", "message": "Add a one-line reason for this change." }` (R17)
- `400 { "error": "no_changes", "message": "Nothing changed." }`
- `400 { "error": "invalid_category", "message": "That isn't one of the 21 categories." }`
- `400 { "error": "business_purpose_required", "message": "A posted row must keep a business purpose." }`
- `400 { "error": "invalid_row", "message": "Vendor can't be blank." }`: a malformed value. The message names the field: "Vendor can't be blank.", "Date must be YYYY-MM-DD.", "Amount must be a number.", "Direction must be charge or credit." or "Notes must be text."
- `400 { "error": "sign_mismatch", "message": "A charge must have a positive amount and a credit a negative one." }`
- `404 not_found`
- `409 { "error": "row_is_void", "message": "A void row can't be edited." }`

**Notes:**
- The row update and its audit-log entries are written in one database transaction, so a change can never land without its log entry. The edit is a Postgres function called through `rpc` (L9). It locks the row, takes the old values from the locked copy, and refuses a void row, so two edits made at once log A to B and then B to C, never A to B and A to C (decision D8).
- Values are compared after normalising (amounts in cents, dates as ISO text), so `240` against a stored `"240.00"` is no change and logs nothing.
- Only fields whose value actually changes are logged.
- A changed `amount` sets `differs_from_statement: true` (R21).
- A category change here doesn't touch vendor rules. Only Review choices do (PRD open question 1, default).
- `statement`, `statement_line`, `statement_component`, `source`, `void` and `amount_at_posting` can't be changed here.
- An edit never changes the row's statement's R29 check status, and never blocks that statement's remaining Review rows (the note under R29).

#### POST /api/ledger-rows/{id}/void

**Purpose:** Void a posted row: it stays visible, leaves every total, and the void is logged (R22, US-24).
**Auth:** required
**Request body:**

```json
{ "reason": "Duplicate subscription charge, refunded on Feb statement" }
```

**Response:** `200` with the same shape as `GET /api/ledger-rows/{id}`, now with `void: true`, `voided_at` set, and the void in `history`.
**Error responses:**
- `400 reason_required`
- `404 not_found`
- `409 { "error": "already_void", "message": "This row is already void." }`

**Notes:** A void is a Postgres function called through `rpc` (L9). It locks the row and refuses one that is already void (decision D8). A void can't be undone. A mistaken void is fixed by posting a corrected row (PRD assumption). A void never changes the row's statement's R29 check status, and never blocks that statement's remaining Review rows (the note under R29).

There is no `POST /api/ledger-rows` (rows enter the ledger only by posting, and cash entry is deferred) and no `DELETE /api/ledger-rows/{id}` (R22). Any `DELETE` on this path returns `405 { "error": "method_not_allowed", "message": "Posted rows can't be deleted. Void the row instead." }`.

### Audit log

#### GET /api/audit-log

**Purpose:** Read audit-log entries, for a row's history or a statement's confirmation (R18, R20).
**Auth:** required
**Query:** optional `ledger_row_id` or `statement_id`. With neither, all of the user's entries, newest first.
**Response:** `200`

```json
{ "entries": [
  { "id": "2c4e6a8b-0d1f-4e3a-9b5c-7d9f1a3b5c7e", "created_at": "2026-02-03T14:25:18Z", "who": "demo@example.com", "action": "confirm_import", "ledger_row_id": null, "statement_id": "b2e4c6d8-1a3f-4b5c-8d7e-9f0a1b2c3d4e", "field": "summary_check", "old_value": "mismatch", "new_value": "confirmed_anyway", "reason": "Statement double-counts the Jan 22 Adobe charge in its total; rows are correct", "details": { "figures": [ { "name": "total_charges", "statement": 2184.37, "extracted": 2152.37, "difference": -32.00 } ] } }
] }
```

**Notes:** Read-only. Entries are written only by the server, as a side effect of `PATCH /api/ledger-rows/{id}`, `POST /api/ledger-rows/{id}/void`, `POST /api/statements/{id}/confirm-import` and `POST /api/statements/{id}/discard`. There is no create, update or delete endpoint, and any `POST`, `PUT`, `PATCH` or `DELETE` on this path returns `405`.

**Database enforcement (R19, US-21):** the backend's migration creates a Postgres trigger on the audit-log table that raises an error on every `UPDATE` and `DELETE`, for every role, including the service role and a direct `psql` session. It also revokes `UPDATE` and `DELETE` on the table from the app's roles. An API check alone doesn't satisfy R19.

The migration also refuses `TRUNCATE` on the audit-log table, by whichever means holds for the role the app connects as: a statement-level `BEFORE TRUNCATE` trigger, and `TRUNCATE` revoked from the app's roles (S14). Row triggers don't fire on `TRUNCATE`, so the row trigger alone would leave the whole log erasable in one statement.

**How the refusal is tested (S13).** The test uses a made-up audit entry with a known id, inserted for the purpose, because an `UPDATE` or `DELETE` that matches no entry proves nothing. Each refusal (`UPDATE`, `DELETE`, `TRUNCATE`) is tried in its own transaction, which is rolled back whatever happens, and the original entry is then read back and confirmed present and unchanged. The test runs over `DATABASE_URL` from a `node` script; `psql` isn't needed.

### Exports

Both exports are read-only copies built from the database at request time. Nothing ever reads an export back in (R26).

#### GET /api/exports/xlsx

**Purpose:** Download an .xlsx with one tab per chosen month plus a Summary tab (R23, R25, R26, US-25).
**Auth:** required
**Query:** exactly one of `months=2026-01,2026-02,2026-03` (one or more) or `year=2026`.
**Response:** `200`, binary.
- `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`
- `Content-Disposition: attachment; filename="QuickBucks_2026-01_to_2026-03_exported_2026-04-02.xlsx"`

**Error responses:**
- `400 { "error": "invalid_period", "message": "Choose one or more months, or a year." }`
- `422 { "error": "nothing_to_export", "message": "No posted rows in the months you chose." }`

**Notes:**
- Each month tab has the ledger's columns (Date, Vendor, Category, Amount, Notes) and a Total row. The Summary tab is the category-by-month grid for the chosen months. Totals match the ledger for the same months.
- Void rows appear on their month tab, marked Void, and are left out of every total (PRD assumption).
- Category cells show the label with its Schedule C line, for example "Travel (line 24a)".
- The file name uses the first and last chosen month and the export date. A single month reads `QuickBucks_2026-01_to_2026-01_exported_2026-04-02.xlsx`. The file holds only the chosen months: choosing January and March gives two month tabs and a Summary of those two, with nothing from February, even though the name reads `2026-01_to_2026-03`.
- The export date is today in `APP_TIME_ZONE` (L19).
- The Export panel has a year choice, built from `years` in `GET /api/ledger/summary`, and it opens on the newest year with posted rows (L18).
- The file must open in Google Sheets with its tabs intact. Use plain values and simple formatting, not macros.

#### GET /api/exports/ytd-csv

**Purpose:** Download a year-to-date CSV grouped by Schedule C category, with a total per category and a grand total (R24, R25, R26, US-26).
**Auth:** required
**Query:** optional `year=YYYY`, defaulting to the newest year with posted rows (L18). For the current year, the range ends today, in `APP_TIME_ZONE` (L19). For a past year, it ends December 31.
**Response:** `200`, text.
- `Content-Type: text/csv; charset=utf-8`
- `Content-Disposition: attachment; filename="QuickBucks_YTD_2026-01-01_to_2026-04-02_exported_2026-04-02.csv"`

```csv
Category,Schedule C line,Date,Vendor,Amount,Business purpose,Notes
Software and subscriptions,27b,2026-01-09,Zoom,15.99,Client calls with Halvorsen Logistics,
Software and subscriptions,27b,2026-01-27,JetBrains,240.00,IDE license for client development work,
Software and subscriptions total,,,,255.99,,
Travel,24a,2026-02-11,United Airlines,612.40,Onsite kickoff with Brightwater Health in Denver,
Travel total,,,,612.40,,
Grand total,,,,868.39,,
```

**Error responses:** `422 nothing_to_export`
**Notes:** Void rows are left out. The grand total matches the ledger's year-to-date total. Categories appear in R35 order. Fields are quoted when they contain a comma, a double quote or a line break, and a double quote inside a field is doubled, so a note holding any of the three stays one field on one record.

## Extraction module

This is the one piece of shared code the contract fixes, because two callers depend on it: the extract endpoint and `evals/run.js` (R33). It lives at `lib/extraction/index.js` and is owned by the backend engineer.

```js
// Step 1. Reads only the card and the period. One model call. Touches no database.
readStatementHeader({ pdf })
// resolves to: { issuer, card_last4, period_start, period_end, pages_total }
// pages_total is counted in code from the PDF, not read by the model.

// Step 2. Reads the rows and returns them with the check results. Touches no database.
extractStatement({
  pdf,          // Buffer: the statement PDF
  header,       // the result of readStatementHeader for this pdf; reused, not read again
  rules,        // [{ vendor, vendor_key, category_id, varies }]: the user's rules, or a case's rules.json
  cardAnswers,  // { "4821": "yes", "7730": "no" }: saved answers by last four, or a case's card.json
  onProgress,   // optional ({ pages_read, pages_total, rows_found }) => void
}) // resolves to:
// {
//   statement: { issuer, card_last4, period_start, period_end, printed_summary },
//   rows: [{ page, line, raw_description, date, amount, direction, statement_component,
//            vendor, category_id, category_source, exclusion, finance_charge, finance_charge_kind }],
//   category_request: [{ page, line }],        // the rows sent to the category call
//   checks: { unverified, summary: {...}, lines: {...} }   // same shapes as Statement.checks
// }
// It throws an ExtractionError (with a user-facing message) on any cut-off,
// unreadable or empty reply. It never returns a partial list (R30).
```

The card-and-period read is its own first step, so the extract endpoint can refuse a known duplicate before any row is read: a known duplicate makes zero row-reading calls. `extractStatement` reuses the header it is given (S11). `evals/run.js` calls both steps in the same order.

`category_request` lists the rows the module sent to the category call: every non-finance row whose vendor has no category rule, Varies vendors included (decision D1). The eval reads it to confirm C06's Varies rows were asked about.

The R29 and R31 checks are exported from the same module (`checkSummary`, `checkLines`) so the statement record can recompute them after Review edits, and the eval's checks of the checks can call them without the model. `checkSummary` works from each row's `statement_component` and signed amount, by the table in `docs/eval-plan.md` ("What each printed figure includes"). The module also exports the test for an unverified import (`no_summary` together with `could_not_run`), which has its own unit test with both statuses forced (decision D3). The model ID is `claude-sonnet-5-5`, set in one place in this module.

The module must load under plain `node` as well as inside Next.js, because `evals/run.js` imports it. It uses relative imports only (no `@/` alias), imports nothing from Next.js, and `package.json` sets `"type": "module"`. The PDF text library is listed as a server external package in `next.config`.

### Model API facts for `claude-sonnet-5-5`

These were read from the current Claude API reference for `@anthropic-ai/sdk` and written here so nobody builds from memory (L13, note N9). The engineers have no web tool. If the installed SDK disagrees with a line below, the SDK wins, and the engineer records the difference in `docs/decisions.md`.

- **Sending the PDF:** a `document` content block (source type `base64`, media type `application/pdf`) placed before the text block. The API's own limits are 32 MB per request and 600 pages. The app's limits are tighter: 10 MB and 100 pages, both checked at upload, so the API's are never reached.
- **Sizes:** context is 1M tokens and the largest reply is 128K tokens. A large `max_tokens` requires streaming: `client.messages.stream(...)`, then `finalMessage()`.
- **A complete reply:** `stop_reason: "end_turn"` is the only one. `"max_tokens"` means cut off. `"refusal"` means declined (details in `stop_details`). Anything but `end_turn` fails the whole read, and that covers `model_context_window_exceeded` too. So does a reply that doesn't parse.
- **Structured output:** `client.messages.parse` with `output_config.format = zodOutputFormat(schema)`. `parsed_output` is `null` when parsing fails.
- **Settings this model refuses with a 400:** `tool_choice` of `"any"` or `"tool"`; `temperature`, `top_p` and `top_k`; `thinking` set to `{ type: "disabled" }` or given `budget_tokens` (thinking is adaptive by default); and an assistant prefill. Citations can't be combined with `output_config.format`.
- **Effort:** set `output_config.effort` explicitly, because the default is high. Start at medium and let the eval decide.
- **Caching:** put `cache_control` on the PDF document block, because the whole PDF is resent with each piece (L11).
- **Optional:** a server-side refusal fallback (`betas: ["server-side-fallback-2026-07-01"]`, `fallbacks: "default"`).

## Scripts (not HTTP)

These carry requirements that have no endpoint. QA and the demo rely on them.

| Command | What it does | R |
|---------|--------------|---|
| `npm run check-env` | Runs `scripts/check-env.js`. Prints only the names of missing environment variables, never a value, and exits non-zero if any of the eight is missing. Also prints "match" or "mismatch" for whether `NEXT_PUBLIC_SUPABASE_URL` and `DATABASE_URL` name the same Supabase project (P2, P3) | — |
| `npm run migrate` | Runs `scripts/migrate.js` over `DATABASE_URL`, applying the SQL in `migrations/`. Creates the schema, the R19 audit-log triggers (`UPDATE`, `DELETE` and `TRUNCATE` refused), the trigger that refuses any change to `amount_at_posting` (L14), row-level security on every table with no policies (L8), the unique indexes (file hash per user; card and period for ready statements), the Postgres functions for every multi-write action (L9), a `schema_version` row, and the private `statements` storage bucket. Safe to run again: a second run changes nothing | R19 |
| `npm run seed` | Runs `scripts/seed.js`. Creates the demo user, `demo@example.com`, with the password from `DEMO_USER_PASSWORD`, and nothing else: no ledger rows, no Review rows, no statement record. The demo statement is `evals/cases/C09/statement.pdf`, which the user uploads; the seed keeps no copy of its own. It logs the email only and never prints the password (K4). Safe to run again | R28 |
| `npm run reset-demo` | Runs `scripts/reset-demo.js`. Retires the demo account (its email becomes a "retired" address stamped with the date and time, and its rows and audit log are left alone), then creates a fresh demo user. Touches no other account and deletes nothing. Safe to run again: if there is no active demo user, because an earlier reset retired one and then stopped, it creates one (T3) | R19, R28 |
| `node evals/generate.js` | Builds each case's `statement.pdf` from its `key.json`. It refuses any key whose rows don't reproduce its printed summary, balance equation and section subtotals to the cent, before rendering anything, and exits non-zero (S7) | R32, R33 |
| `npm run eval` | Runs `node --env-file=.env evals/run.js`: `readStatementHeader` and `extractStatement` on cases C01–C09, the two-tier scorecard, then elapsed time, request count and exit code (T6). Exits non-zero on FAIL. Reads and writes no database. Appends to `evals/runs.log` and refuses an eleventh full run (`docs/eval-plan.md`, "Running it") | R32, R33 |

Every `npm run` entry above starts its script as `node --env-file=.env <script>` (Node 22 or later), so each one loads `.env` the same way and nothing reads the file itself (note N1). After a migration, the backend reads `schema_version` back through the app's own database client, to prove the migration landed in the project the app reads (P3). No script prints, logs or stores the demo password.

QA's tests live in `tests/` at the project root. Two tests are fixed here. Backend stage 2 fetches two different records by id and checks each comes back as itself, then an absent id (`404 not_found`) and the signed-out path (`401 not_signed_in`) (T1). One export test uses two chosen months with a populated month between them, a refund, a void, and a note holding a comma, a quote and a line break; both files are parsed and compared with the ledger (T2).

## Conventions

- All request and response bodies are JSON, except the upload (`multipart/form-data`) and the two exports (file downloads).
- Timestamps are ISO 8601 strings in UTC (`"2026-02-03T14:11:40Z"`). Transaction and period dates are `YYYY-MM-DD`. Months are `YYYY-MM`.
- Amounts are JSON numbers with two decimals, stored as `numeric(12,2)`. Charges are positive, credits negative (R34).
- IDs are UUID v4 strings, except categories (fixed slugs), cards (addressed by `last4`) and missed lines (ids local to their statement).
- The backend never returns `user_id` in response bodies. It's implicit from the session.
- `POST` that creates a record returns `201 Created` with it. Action endpoints (`/post`, `/void`, `/confirm-import`, `/discard`, `/extract`, `/post-ready`) return `200`, except `/post`, which returns `201` with the new ledger row.
- `PATCH` makes a partial update and returns `200 OK` with the updated record. This contract uses `PATCH`, not `PUT`, because every edit touches a few fields of a larger record.
- `DELETE` returns `204 No Content`. The only `DELETE` in this contract is `DELETE /api/review-rows/{id}`.
- Error responses use the shape `{ "error": "short_code", "message": "Human readable." }`, with optional extra fields such as `blocked_reasons`. Where a story names the on-screen text, the `message` is that text, and the frontend shows it as is.
- At MVP, core-loop endpoints (statements, Review rows, posting, the ledger, the audit log, exports) have the error responses listed. R29–R31 are core loop and get full error handling (`docs/scope.md`).
- Deploy-ready (decisions.md): every URL and key comes from environment variables listed in `.env.example`, and no file is written to local disk. The app must run against a different Supabase project and origin by changing environment variables only.

## What agents must NOT do

- Do not add or remove endpoints without updating this file first.
- Do not change response shapes. The frontend and backend engineers build against this document in parallel, and shape drift breaks the build.
- Do not skip JWT verification on any route under `/api`.
- Do not add a delete endpoint for ledger rows, or any update or delete path for audit-log entries. Do not rely on the API alone for R19: the database must refuse.
- Do not save a partial extraction. A failed read saves no rows (R30).
- Do not let the model do the R29 arithmetic or the R31 matching. Both are code.
- Do not copy the extraction code into `evals/`. The eval imports `lib/extraction/index.js`.
- Do not write an audit-log entry for any Review action (R7).
- Do not use real card data anywhere, including the statements in an earlier private prototype's folder (R28).
- Do not hard-code a URL, key or Supabase project, and do not write files to local disk.
- Do not open, print, search or copy `.env`. Do not print, log, capture or store the demo password anywhere (L35, K4).
- Do not edit `statement_component`, `statement_line` or `amount_at_posting` after they are set.
- Do not build a landing page, and do not mount product pages under `/app/*` (L21).
- Do not run a multi-write action as two separate writes. Edit, void, post, post-all, discard, confirm-import and the read's final save are each one Postgres function (L9).

## R-trace

Every R-number in `docs/scope.md`, with the endpoints, fields and scripts that carry it.

| R | Carried by |
|---|-----------|
| R1 | `POST /api/statements`, `POST /api/statements/{id}/extract` |
| R2 | ReviewRow `date`, `amount`, `vendor`, `category_id`; `GET /api/review-rows` |
| R3 | ReviewRow `category_source` (`RULE`, `MODEL`, `WAITING_ON_CARD`); finance-charge rows marked `RULE` by `POST /api/cards/{last4}/finance-charge-answer` |
| R4 | `PATCH /api/review-rows/{id}` (`vendor`, `category_id`) |
| R5 | `blocked_reasons: no_business_purpose`; `POST /api/review-rows/{id}/post` returns `422`; `PATCH /api/ledger-rows/{id}` refuses an empty business purpose |
| R6 | ReviewRow `exclusion`; pre-marks in extract; `PATCH /api/review-rows/{id}`; `blocked_reasons: excluded` |
| R7 | No Review endpoint writes an audit-log entry (Review rows section, `DELETE /api/review-rows/{id}`) |
| R8 | `POST /api/review-rows/{id}/post` saves a rule; `rule_choice: update_rule` in `PATCH /api/review-rows/{id}`; `GET /api/vendor-rules` |
| R9 | Extract applies rules by `vendor_key` and asks Claude only about vendors with no category rule (Varies vendors are asked, finance charges are not); VendorRule `vendor_key`; `vendorKey` in `lib/vendor-key.js`; module `category_request` |
| R10 | `rule_choice` (`update_rule`, `just_this_once`, `vendor_varies`), stored on ReviewRow `rule_choice` and honoured at post; `category_changed_pending_choice` settled at post; VendorRule `varies` |
| R11 | `POST /api/statements` `409` (file hash, per user); `POST /api/statements/{id}/extract` `409` (card and period), record kept as `failed` with `error_code: duplicate_period`; unique index on card and period for ready statements; both checks ignore discarded statements; `POST /api/statements/{id}/discard` (note under R11, US-43) |
| R12 | `POST /api/review-rows/{id}/post`; LedgerRow `statement`, `statement_line` (kept for a repaired missed line), `added_by_hand`, `source`; `GET /api/statements/{id}/file` |
| R13 | `GET /api/ledger-rows?month=` and `?year=`; `total` |
| R14 | `GET /api/ledger/summary` (`years`, default year) |
| R15 | `GET /api/ledger-rows?month=&category_id=` |
| R16 | `GET /api/ledger-rows/{id}`; `PATCH /api/ledger-rows/{id}` |
| R17 | `PATCH /api/ledger-rows/{id}` and `POST /api/ledger-rows/{id}/void` return `400 reason_required` |
| R18 | AuditLogEntry; one entry per changed field from `PATCH /api/ledger-rows/{id}`; entries for void, confirm import and discard (`discard_statement`); `GET /api/audit-log` |
| R19 | No update or delete endpoint for the audit log (`405`); the Postgres triggers (`UPDATE`, `DELETE`, `TRUNCATE`) and revoked rights from `npm run migrate`; the refusal test with a made-up entry; `reset-demo` deletes nothing |
| R20 | `GET /api/ledger-rows/{id}` `history`; `GET /api/audit-log?ledger_row_id=` |
| R21 | `differs_from_statement`, set by an amount change in `PATCH /api/review-rows/{id}` or `PATCH /api/ledger-rows/{id}` |
| R22 | `POST /api/ledger-rows/{id}/void`; no `DELETE` on ledger rows (`405`); void rows out of every total and the summary |
| R23 | `GET /api/exports/xlsx` |
| R24 | `GET /api/exports/ytd-csv` |
| R25 | `Content-Disposition` file names on both exports |
| R26 | Exports are read-only downloads built from the database; no endpoint reads an export back |
| R27 | Auth section: Supabase email/password and Google; Bearer token verified by JWKS |
| R28 | `npm run seed` (creates the demo user; the demo statement is `evals/cases/C09/statement.pdf`); `npm run reset-demo` |
| R29 | Statement `checks.summary`; `blocked_reasons: statement_totals_mismatch`; `POST /api/statements/{id}/confirm-import` (reason required, one database function); `statement_component` on ReviewRow and LedgerRow; posted rows counted at LedgerRow `amount_at_posting` and its sign, so ledger edits and voids never change the check; `checkSummary` in the extraction module |
| R30 | `POST /api/statements/{id}/extract` all-or-nothing, `502 reading_failed`, `status: "failed"`, `error_code`; every physical page accounted for; `400 too_many_pages`; `checks.unverified` and `blocked_reasons: import_unverified` (the note under R30); `attempt`; `ExtractionError` |
| R31 | Statement `checks.lines` (`missed_lines`, `possibly_invented_row_ids`, `could_not_run`), flags that never block on their own; ReviewRow `possibly_invented`; `POST /api/review-rows` with `from_missed_line_id`; matching by page and line, then content; `checkLines` |
| R32 | `node evals/generate.js`, `npm run eval` (cases C01–C05) |
| R33 | Extraction module shared with `evals/run.js`; Scripts table |
| R34 | Signed `amount` and `direction` on ReviewRow, LedgerRow and module rows; `400 sign_mismatch` |
| R35 | `GET /api/categories`; `400 invalid_category`; off-list suggestions left uncategorized; gas and car repairs pre-marked `personal` |
| R36 | `GET /api/cards`; `POST /api/cards/{last4}/finance-charge-answer` (once, `409` after); `needs_card_answer`; `finance_charge`, `finance_charge_kind`; `WAITING_ON_CARD`; `rule_choice_not_allowed` |
| R37 | Separate `vendor_key` per sub-brand; extract keeps sub-brands apart; `GET /api/vendor-rules` |
