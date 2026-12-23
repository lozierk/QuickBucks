# Assumptions ledger — quickbucks-mvp

Written 2026-12-21 with `wargames/quickbucks-mvp.md`. Every item is something the spec, the kit and the mission brief could not settle. The operator resolved all 36 on 2026-12-21; each resolution is recorded under its item, word for word. Spec and kit changes that follow from them happen at Stage 4.

Each item follows the pipeline's format: what is needed, why it matters, and what happens if it is guessed wrong. Where I have a view, a "Recommended" line follows the item. A recommendation is not a resolution. The move numbers (M01–M30) point into the wargame.

No real card data, keys or personal addresses belong in an answer written into this file. The repo is public.

## A. How the fixes reach the agents

**L1** (NEEDS INPUT: the channel for everything resolved below. Either more text in the files the kit's agents read (`scope.md`, `prd.md`, `api-contract.md`, `decisions.md`), or edits to the kit (`.claude/agents/*.md`, `sprint-zero.md`), or both — the agents do not read `user-stories.md` or `eval-plan.md` at baseline, and three Definition of done items depend on those two files — if guessed wrong, resolved answers sit in a file no agent opens, and the build repeats the failures this wargame found.) M04, M19, M29.
Recommended: both. Spec for product facts, kit for QA's tools and report shape.

**Resolved (2026-12-21):** Both. Product facts go into the spec files the agents read (scope.md, prd.md, api-contract.md, decisions.md). Kit edits make backend-engineer and frontend-engineer read docs/user-stories.md and docs/eval-plan.md, add the upload and select tools to qa-engineer (L26), and give QA's report an "untested" result (Definition of done item 4). Every kit edit is also logged in KIT_IMPROVEMENTS.md.

**Amended (2026-12-21):** qa-engineer also reads docs/user-stories.md and docs/eval-plan.md.

**L2** (NEEDS INPUT: where the Next.js project root is: the repo root, or a subfolder, and its name — the kit says `app/` without saying which it means, and the contract's paths (`app/api/`, `lib/extraction/`, `evals/`, `npm run …`) assume one root — if guessed wrong, the scaffolding tool decides, every contract path is off by a level, and `.env` is not loaded.) M05.

**Resolved (2026-12-21):** The Next.js project root is the repo root.

**L3** (NEEDS INPUT: whether the generated app code, `evals/` and its PDFs are meant to be committed to this public repo, and whether `.next/` and the build folders should be added to `.gitignore` first — `.gitignore` covers `/server/` and `/client/` but not the nextjs folders, and an auto-commit hook may be active — if guessed wrong, build output or half-built code is published without a decision.) M05.

**Resolved (2026-12-21):** No app code is committed to sprint-zero-kurt. The final home is a new repo, lozierk/QuickBucks, after the operator's manual test. Before the build, add .next/, /app/, /lib/, /evals/ and /scripts/ to .gitignore.

**L4** (NEEDS INPUT: whether the main session may change the spawn pattern: backend first until the scaffold and migration exist, then frontend; and whether the backend may be split into two spawns in sequence (extraction and evals, then the API). Also who owns `package.json`, `next.config`, the root layout and `lib/` — the kit spawns both engineers in one turn while requiring the backend to scaffold first, and the backend's job may exceed one sub-agent's context — if guessed wrong, two scaffolds collide (abort A8), or the eval is built last and thin.) M06, M19.
Recommended: backend-first, and split the backend.

**Resolved (2026-12-21):** Backend first, then frontend. The backend runs as two spawns in sequence: (1) scaffold, migration, extraction module and evals/; (2) the API routes, seed and reset-demo. The backend owns package.json, next.config, the root layout and lib/. The frontend owns the product pages and components.

## B. The environment

**L5** (NEEDS INPUT: the exact environment variable names for the browser-side Supabase values, the site origin and the Anthropic key, and confirmation that `.env` already holds an Anthropic key with access to `claude-sonnet-5-5` — `.env.example` lists four Supabase names only, the frontend agent file gives Vite names that Next.js ignores, and the preflight checks none of the extra names — if guessed wrong, the build passes preflight and fails an hour later at the first extraction or the first sign-in.) M02. I did not read `.env`.

**Resolved (2026-12-21):** The operator confirmed .env now holds ANTHROPIC_API_KEY alongside the Supabase values. Names: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY, DATABASE_URL, ANTHROPIC_API_KEY, NEXT_PUBLIC_SITE_URL, APP_TIME_ZONE, DEMO_USER_PASSWORD. .env.example lists all eight, and the preflight checks all eight are set (never their values). The operator copies values into the new names himself; no agent reads .env.

**L6** (NEEDS INPUT: whether the Supabase project is new and empty, whether it is on the free tier, and whether "Confirm email" is already off — a reused project can hold tables with the same names, a free project pauses after a week idle, and the kit's preflight never mentions email confirmation — if guessed wrong, tables are silently wrong, the app looks broken, or sign-up returns no session.) M03.

**Resolved (2026-12-21):** The project is new and empty ("No tables or views"), on the Pro plan (it does not pause), and Confirm email is off.

**L7** (NEEDS INPUT: whether the project signs tokens with asymmetric keys, so the JWKS address returns keys — the contract verifies against JWKS with RS256 and ES256 only — if guessed wrong, every protected request returns 401.) M03.
Recommended: check the JWKS address in a browser before the run.

**Resolved (2026-12-21):** The project's current signing key is ECC (P-256), so JWKS returns an ES256 key. The contract's RS256/ES256 verification stands.

**L8** (NEEDS INPUT: which key route handlers use for the database, and whether row-level security is on for every table — the contract allows the secret key with explicit `user_id` filters, the backend agent file says the secret key is "used only by the seed script, never imported by route files", and neither says who writes policies — if guessed wrong, either the browser's publishable key can read and write every table directly, including inserting audit entries, or route handlers see no rows.) M08.
Recommended: secret key on the server, row-level security on with no policies.

**Resolved (2026-12-21):** The secret key is used server-side only, by route handlers and scripts, overriding the backend agent file's "seed script only" line. Row-level security is on for every table with no policies, so the browser's publishable key cannot read or write any table directly.

**L9** (NEEDS INPUT: how multi-write actions get a transaction: Postgres functions called by `rpc`, or the `pg` client inside route handlers — the contract requires one for a ledger edit, and post and discard need one to close their race — if guessed wrong, an edit can land without its log entry, or the choice adds deploy work the "deploy-ready" decision meant to avoid.) M09, M16.
Recommended: `rpc` functions.

**Resolved (2026-12-21):** Multi-write actions (ledger edit plus its audit entry, post, discard, void) are Postgres functions called through rpc, each one transaction.

**Amended (2026-12-21):** confirm-import is also a Postgres function called through rpc.

**L28** (NEEDS INPUT: whether QA runs against the same Supabase project as the demo, and what happens to QA's test users — QA creates `qa-test-<timestamp>` users in the hosted project, and any with audit entries cannot be deleted once the R19 trigger exists — if guessed wrong, the demo project fills with undeletable test accounts, or a later clean-up attempt fails with an opaque database error.) M08, M29.

**Resolved (2026-12-21):** QA, demo and development share the current Supabase project. Leftover qa-test-* users are accepted. Real books go into a new project at deploy time (decisions.md, deploy-ready item 4).

**L35** (NEEDS INPUT: the permission mode the executor session and its sub-agents will run in, and whether they may read `.env`, install packages, call the Anthropic API and write to the hosted database without prompts — this session denies reads of `.env` files, and the kit's backend expects to copy one — if guessed wrong, the build stalls on prompts or an engineer works around a deny rule.)

**Resolved (2026-12-21):** The executor runs in auto mode with the .env deny rules kept. Agents never read or copy .env; Next.js loads it at runtime. Package installs, Anthropic API calls through the app and scripts, and writes to the hosted database are allowed.

## C. Product decisions the spec leaves open

**L10** (NEEDS INPUT: what happens to a statement stuck at `reading`: after how long it counts as failed, and what `POST /api/statements` returns when the file's hash matches a statement at `reading` — a restart during the one-to-two-minute read leaves the status stuck, and extract, discard and re-upload then all refuse or have no defined answer — if guessed wrong, a statement is locked out permanently with no screen that can free it.) M10, M15.

**Resolved (2026-12-21):** A statement at "reading" for more than 10 minutes counts as failed, with the message "Reading was interrupted. Try again." Extract may be retried on it. POST /api/statements with a matching hash returns 200 with the existing record, as for "uploaded" and "failed".

**L11** (NEEDS INPUT: the rule for joining a long statement read in pieces — the user stories say "Decide how the pieces are joined before building US-05" and nothing decides it; C04 exists to test it — if guessed wrong, a transaction split across a page is read twice or not at all, and the capture gate, which allows no reruns, fails the build.) M11.
Recommended: attach the whole document to each call, ask for rows whose first line starts in the given page range, key rows by page and line, never de-duplicate by value.

**Resolved (2026-12-21):** Accepted as recommended: attach the whole PDF to each call, ask only for rows whose first line starts in the given page range, key rows by page and line, and never de-duplicate by value.

**L12** (NEEDS INPUT: how "empty when the page has transactions" is detected on a scanned PDF with no text layer — on other PDFs code can compare with the text layer; on a scan it cannot — if guessed wrong, a scan that returns no rows for a page is accepted as complete, which R30 forbids.) M11.

**Resolved (2026-12-21):** For each page in the transaction section, the model must return rows or an explicit "no transactions on this page" marker. A page with neither fails the read (R30). R29's count-and-total check is the backstop.

**L14** (NEEDS INPUT: whether the database should also refuse any change to `amount_at_posting` — the contract forbids it at the API only, and R29's recompute depends on it — if guessed wrong, one careless update makes every statement's check quietly wrong, with no error.) M12.
Recommended: yes, a trigger in the same migration.

**Resolved (2026-12-21):** Yes. A trigger in the same migration refuses any change to amount_at_posting once set.

**L15** (NEEDS INPUT: whether "Claude is asked only about vendors with no rule" (R9) must be built as written, with a second call for categories, or whether one call whose categories code then overwrites is acceptable — the second is cheaper and breaks the sentence — if guessed wrong, R9 is reported as passing on a build that does not do what it says, and QA can only tell by reading the code.) M14.

**Resolved (2026-12-21):** Build R9 as written: one call reads the rows, then a second call categorizes only vendors with no rule (not Varies, not finance charges).

**Amended (2026-12-21):** Build R9 as written: one call reads the rows, then a second call categorizes every non-finance row whose vendor has no rule. Varies vendors are included, because R10 requires a fresh MODEL suggestion for them.

**L16** (NEEDS INPUT: the exact `vendor_key` rule: whether punctuation is removed or replaced by a space, and how accents and "&" are handled — "Google-Ads" becomes `googleads` or `google ads`, and the eval must use the same function — if guessed wrong, rules silently fail to fire for hyphenated or dotted vendor names.) M14.

**Resolved (2026-12-21):** vendor_key = lowercase, accents removed, "&" becomes "and", every other punctuation mark becomes a space, runs of spaces collapsed, trimmed. "Google-Ads" becomes "google ads". One shared function in lib/; the eval imports it.

**L17** (NEEDS INPUT: the fate of a statement refused mid-read as a card-and-period duplicate: removed, as the contract says, or kept with a terminal status and the message in `error` — the deploy-ready rule says the client learns the outcome only by polling, and polling a removed record returns 404 — if guessed wrong, the user sees a generic failure with no reason, or the later background-job move needs a client change the decision promised to avoid.) M15, M22. This is operator risk 12.
Recommended: keep the record.

**Resolved (2026-12-21):** Keep the record. Status "failed", error_code "duplicate_period", and a message naming the statement already imported (card and period). The client learns this by polling. The record can be discarded.

**L18** (NEEDS INPUT: which year the ledger and the year-to-date CSV use by default, and whether the Export panel offers a year choice — the CSV defaults to the current year, the contract's examples date the seed rows in 2026, and today is 21 December 2026 — if guessed wrong, from 1 January the ledger opens empty and the CSV returns "No posted rows", so Definition of done item 3 fails on a calendar date.) M18, M23, M30.
Recommended: default to the newest year with posted rows.

**Resolved (2026-12-21):** The ledger and the year-to-date CSV default to the newest year with posted rows. The Export panel has a year choice.

**L19** (NEEDS INPUT: the time zone for "today" and for the export date in file names — the server computes both, and UTC is a day ahead of Eastern time each evening — if guessed wrong, file names carry tomorrow's date, and on 31 December the wrong year.) M18.

**Resolved (2026-12-21):** "Today" and export file-name dates use APP_TIME_ZONE, default America/New_York.

**L21** (NEEDS INPUT: whether the app has the kit's landing page at `/`, where product pages live, and where log out lands — the frontend agent file requires a landing page with "Features", "Pricing" and fake customer logos, mounts product routes under `/app/*` and sends log out to `/`; the stories say `/review`, `/ledger` and log out to `/login`; QA's script starts at a landing page and expects `/login` after log out — if guessed wrong, the demo opens on a fake marketing page, or QA's first sign-in step fails for the wrong reason.) M21, M26.

**Resolved (2026-12-21):** No landing page. "/" redirects to /login when signed out and to /review when signed in. Product routes are /review and /ledger as the stories say (not /app/*). Log out goes to /login. This overrides the frontend agent file.

**L24** (NEEDS INPUT: how Google sign-in completes: a client page at `/auth/callback` with the browser client, or the cookie-based server client throughout — the contract describes a server route handler that exchanges the code, which the kit's browser-only client cannot support — if guessed wrong, Google sign-in ships broken, and because QA cannot test it, the operator is the one who finds out.) M21.

**Resolved (2026-12-21):** /auth/callback is a client page that uses the browser client to complete the sign-in, then redirects to /review. The Bearer-token design stays.

**L31** (NEEDS INPUT: what `line` means in `statement_line` and in the answer keys (the nth transaction on the page, or the nth text line), and which page and line a transaction split across a page break carries — the eval breaks ties on page and line, and the detail panel shows them to the user — if guessed wrong, identical same-day charges fail to match one to one, or the provenance shown points at the wrong line.) M11, M13.

**Resolved (2026-12-21):** "line" is the nth transaction on its page, starting at 1. A transaction split across a page break carries the page where it starts.

## D. The eval and the seed statement

**L20** (NEEDS INPUT: what counts as a pass after a capture failure is fixed (one clean full run, or more), and a spend limit for eval runs during the build — the plan forbids reruns of the capture tier, and an engineer's natural loop is to adjust and rerun until it passes — if guessed wrong, the hard gate is passed by repetition, or a real bug is treated as model noise.) M19, M28.

**Resolved (2026-12-21):** A capture-tier failure is a bug, not noise. After a code fix, the full eval set must pass twice in a row. The build stops and asks the operator after 10 full eval runs. No dollar budget is set.

**L22** (NEEDS INPUT: the seed statement's row count — `eval-plan.md` says C09 has 15 rows on 1 page, the contract's example statement shows 24 transactions, and operator risk 14 asks for about 20–25 — if guessed wrong, the key, the generated PDF and the plan disagree, or Review does not fit one screen at 1080 pixels high once the banner and the card question are above it.) M20, M24. This is operator risk 14.

**Resolved (2026-12-21):** C09 keeps 15 rows on 1 page, as eval-plan.md says. Operator risk 14's "20-25" is withdrawn.

**L23** (NEEDS INPUT: the seed statement's content: the made-up issuer's name, the card's last four digits, the statement period, and the vendor list — the contract's examples use "Northgate Card Services" and card 4821 without saying they are the chosen values; the statement must include one gas charge, one interest charge and a card payment — if guessed wrong, the demo shows vendors a consultant would not have, or an issuer name that resembles a real one.) M20.

**Resolved (2026-12-21):** Issuer "Lichen Card Services" (made up), card 4821, period November 2026. Vendors: Zoom, Adobe, Delta, Marriott, a coworking space, AWS, LinkedIn, plus one gas charge, one interest charge and one card payment, within the 15 rows.

**L32** (NEEDS INPUT: the demo user's email and password, and which user QA uses to walk Definition of done item 3 — the contract's examples use an address at a domain that may belong to someone; QA walking the loop as the demo user leaves the seed statement already imported — if guessed wrong, a real person's domain appears in a public repo, or the first demo upload is refused as a duplicate.) M20, M30.
Recommended: an `example.com` address, and a reset before every take.

**Resolved (2026-12-21):** Demo user demo@example.com, password from DEMO_USER_PASSWORD (never committed). QA walks Definition of done item 3 as its own qa-test-* user, never the demo user. reset-demo runs before every recording take.

**Amended (2026-12-21):** QA walks Definition of done item 3 as the demo user (matches US-27), then runs reset-demo so the demo starts clean. QA's API tests use its own qa-test-* user. The operator confirms the reset in his manual test.

## E. The demo recording (new requirements, operator risks 13 and 14)

**L25** (NEEDS INPUT: the naming convention for control handles (accessible names, `data-testid`, or both), the list of controls that must have one, and the viewport the screens are laid out for — the kit requires test ids only for sign-in and create forms, and the spec names no viewport — if guessed wrong, the recording script is written against whatever markup exists and breaks on the next build or the next take.) M24.

**Resolved (2026-12-21):** Both accessible names and data-testid on these controls: sign-in fields and button, upload control, the card finance-charge question, each Review row's vendor, category, business purpose and exclude controls, Post, Post all ready, Discard statement, ledger month and Year tabs, the row detail panel's edit fields, reason and save, Void, and both export buttons. Screens are laid out for a 1920x1080 viewport.

**L27** (NEEDS INPUT: whether the should-have stories **Post all ready** (US-32) and reading progress (US-31) are required for this build, and how QA reports a should-have that was not built — a 60–90 second video cannot hold a business purpose typed on twenty rows one at a time, and the MVP rule lets engineers skip should-haves — if guessed wrong, the demo cannot fit its time, or a skipped story is reported as a failure.) M24, M29.

**Resolved (2026-12-21):** US-31 (reading progress) and US-32 (Post all ready) become Must-have for this build. QA reports any should-have that wasn't built as "not built", not as a failure.

**L29** (NEEDS INPUT: whether the Playwright recording script is part of this mission or written afterwards, by whom, and whether the video may cut or speed up the reading wait — the demo runs the real model, so the wait and the vendor names vary between takes — if guessed wrong, the build is declared done with no way to record it, or the script depends on text the model changes.) M24, M30.

**Resolved (2026-12-21):** The Playwright recording script is not part of this mission. It is written after QA passes, in a separate session. The video may cut or speed up the reading wait. The script relies on test ids, never on model-written text.

## F. QA

**L26** (NEEDS INPUT: whether `qa-engineer`'s tool list gains the browser file-upload and select tools, and, if not, whether uploading through the API with a token counts as the upload step passing — QA has no file-upload tool, the first step of the core loop is a file upload, and baseline QA has no "untested" result — if guessed wrong, the run ends in `QA_NEEDED` on a working build, or the **Upload statement** button is reported as passing without ever being clicked.) M22, M27.
Recommended: add the tools.

**Resolved (2026-12-21):** Add mcp__playwright__browser_file_upload and mcp__playwright__browser_select_option to qa-engineer's tools.

## G. The executor

**L30** (NEEDS INPUT: the deadline and the budget for the build and the demo — neither is in the spec — if guessed wrong, the wargame's trade-offs (backend-first, split spawns, extra eval runs) are priced against nothing.)

**Resolved (2026-12-21):** No deadline (the due date has passed) and no dollar budget. The full pipeline runs.

**L33** (NEEDS INPUT: confirmation or correction of how Opus 5.5 behaves at medium effort on a build this size — the wargame assumes it follows the agent file over a pointer to another file, reports done once the app boots, and uses the framework patterns it knows best even when a newer version installs; these are assumptions, not measurements — if guessed wrong, the wargame's most likely failures are in the wrong places.)

**Resolved (2026-12-21):** Not measured. The operator's own notes say the 5.5 effort levels have not been re-swept. Treat the wargame's assumptions as plausible, and rely on the tutor's review after each stage.

**L34** (NEEDS INPUT: whether one `backend-engineer` spawn can hold the whole backend: about 27 endpoints, the migration, the extraction module, two checks, nine answer keys of about 340 rows, a two-layout PDF generator, the scorer, the seed and the reset — I do not know the sub-agent's working limit at this effort — if guessed wrong, detail from the contract is lost late in the job, and the parts built last are the thinnest.) See L4.

**Resolved (2026-12-21):** See L4. The backend is split into two spawns.

**L36** (NEEDS INPUT: what "a failed retry" means for the high-effort rule — `/sprint-zero` has no automatic retry; a failed engineer ends the run in `BUILD_NEEDED`, and recovery is a manual re-spawn that builds on what exists — if guessed wrong, high effort is never used, or it is used on the first re-spawn against the operator's rule.) M25.

**Resolved (2026-12-21):** "A failed retry" means an engineer ends in BUILD_NEEDED, is re-spawned once at medium effort, and fails again. The next attempt then runs in a new session at high effort.

**L13** (NEEDS INPUT: the current API facts for `claude-sonnet-5-5` that extraction depends on: how a PDF is sent, the reply size limit, how a cut-off reply is signalled, how structured output is requested, and which request settings the model accepts — the engineers have a shell but no web tool, and my own knowledge of this model's limits should not be trusted here — if guessed wrong, extraction is built on a remembered API, and truncation goes undetected, which is the exact failure R30 exists to stop.) M11.
Recommended: have the answers written into the spec from the current docs before the run.


**Resolved (2026-12-21):** Current API facts for claude-sonnet-5-5 from @anthropic-ai/sdk (Claude API reference, cached 2026-11-03): PDF goes in a document block (source type base64, media_type application/pdf) before the text block; limits are 32 MB per request and 600 pages. Context is 1M tokens and max output 128K; large max_tokens requires streaming (messages.stream then finalMessage). stop_reason "end_turn" is the only complete reply: "max_tokens" means cut off and "refusal" means declined (details in stop_details). Under R30, any other stop_reason, or a parse failure, fails the whole read. Structured output uses client.messages.parse with output_config.format = zodOutputFormat(schema); parsed_output is null when parsing fails. tool_choice "any" or "tool" returns 400 on this model. Citations cannot be combined with output_config.format. temperature, top_p and top_k return 400. thinking is adaptive by default; {type:"disabled"} and budget_tokens return 400. Assistant prefill returns 400. Set output_config.effort explicitly (default is high): start at medium and let the eval decide. Cache the PDF document block (cache_control) because it is resent for each piece. Optional: server-side refusal fallback (betas ["server-side-fallback-2026-07-01"], fallbacks: "default").