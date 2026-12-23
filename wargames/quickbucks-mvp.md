# Battle plan — quickbucks-mvp

This is the Stage 2 wargame, amended at Stage 4 on 2026-12-21 after the red-team's REWORK verdict. It is Appendix A (the battle plan) and Appendix B (the abort conditions) of the final PRD. Appendix C is `wargames/quickbucks-mvp-disposition.md`. The spec body is the seven files in `docs/`. The Stage 2 text as the red-team read it is kept unchanged in `wargames/redteam-handoff/quickbucks-mvp.md`.

It is a simulation of the build, not a plan and not a run. Nothing has been built.

**Executor:** Claude Opus 5.5 at medium effort, as the main session running `/sprint-zero`, with the kit's agents inheriting it. How it behaves at that effort is assumed, not measured (ledger L33). The assumptions: it follows the instructions nearest to hand (the agent file) over a pointer to another file; it reports done once the app boots; it reaches for the framework patterns it knows best; and one sub-agent's context is finite. A tutor session reviews after each stage.

**How to read a move.** Each has the move, what to expect (something a script or a grep could check), the failure signal, the most likely failure, the counter-move, and forks. Every fork starts "If you observe". The 26 moves the red-team named also carry a "Gate", which is one simulated failure at that move's gate and its recovery. M07, M18, M21 and M24 were not named; they are amended only where a decision overturned them.

**What changed since Stage 2.** All 36 ledger items are resolved and folded into `docs/` and `.claude/`. The build runs in three stages, not two parallel engineers (`docs/scope.md`, "Build stages"). The kit's stage ids are `backend-1`, `backend-2` and `frontend`, tracked in `.sprint-zero/status.json` under `build.stages`.

## The finding that shaped Stage 2, and where it stands

Stage 2 found that three of the four Definition of done items depended on things the kit didn't make its agents do. That is now closed in the kit: both engineers and QA read `docs/user-stories.md` and `docs/eval-plan.md`, QA runs the eval, QA's report is a criterion-to-evidence checklist, and QA has an "untested" and a "not built" result. The remaining risk is that an agent skims a file it was told to read. Each stage's required evidence is the check on that.

## Phase 0 — Before the command runs

### M01 — Protect the spec, then invoke

- **Move:** The operator confirms all seven spec files, backs up `docs/` outside the repo, then runs `/sprint-zero` with the reference URLs and no flags (P1).
- **Expect:** `ls docs/` shows `scope.md`, `reference-brief.md`, `prd.md`, `decisions.md`, `user-stories.md`, `api-contract.md` and `eval-plan.md`, each larger than zero bytes, and `grep -c "## Build stages" docs/scope.md` prints 1. The backup holds the same seven files with the same checksums. The command prints "already exists — skipping" for each spec step.
- **Failure signal:** A prompt asking for a project name, any line saying `docs/` was deleted, or a spec step that starts writing a file.
- **Most likely failure:** Six files are present and `eval-plan.md` is missing or is an old copy. The kit's guard counts six, so it passes, and the backup preserves the defect. Backend stage 1 then has no plan for `evals/`.
- **Counter-move:** Stop before invoking. Restore `eval-plan.md` from the tutor's backup and compare checksums again. Second order: if `--fresh` was passed by mistake, `docs/` is deleted; restore all seven from the outside copy. Third order: no outside copy exists, so abort (AC1).
- **Forks:** If you observe the "cannot be told" question, no status file exists but code folders do: do not answer from the files, ask the operator which it is, and write nothing until he answers. If you observe the pointer to `/sprint-zero-refine`, a status file says a baseline finished: stop and ask.
- **Gate (simulated):** The checksum of `docs/api-contract.md` in the backup differs from the working copy, because the backup was taken before the last tutor fix. Recovery: take the backup again, compare all seven, then invoke.

### M02 — Environment preflight

- **Move:** Step 1b runs `node --env-file=.env scripts/check-env.js` (P2). Nothing opens `.env`.
- **Expect:** The script exits 0 and prints no missing name, for all eight: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `DATABASE_URL`, `ANTHROPIC_API_KEY`, `NEXT_PUBLIC_SITE_URL`, `APP_TIME_ZONE`, `DEMO_USER_PASSWORD`. Its output contains no value.
- **Failure signal:** `MISSING: <names>` and a non-zero exit. Or "Cannot find module scripts/check-env.js".
- **Most likely failure:** `scripts/check-env.js` doesn't exist yet. It has to exist before the run, and the scaffold that would create `scripts/` is backend stage 1. The kit then falls back to its inline check, which covers five names and misses `ANTHROPIC_API_KEY`, `NEXT_PUBLIC_SITE_URL` and `APP_TIME_ZONE`.
- **Counter-move:** The file is written before the run, in the tutor's pre-build session, and its presence is a P2 check. Second order: a standalone script later loads `.env` a different way (a `dotenv` import) and sees different values than the app; every script uses `node --env-file=.env`. Third order: an agent "helpfully" greps `.env` to debug; the deny rules stop it, and it must report the blocked read, not work around it.
- **Forks:** If you observe `MISSING:` with any name, stop before the build and give the operator the names; do not derive one name from another. If you observe exit 0, continue. If you observe an agent's tool call on `.env` denied, that is correct: carry on without it.
- **Gate (simulated):** The check is run with an empty parent environment and one name removed from a test env file: it prints that one name and exits 1. Then with all eight: exit 0. Recovery for the real case: the operator fills the name, and the check is run again.

### M03 — The Supabase project itself

- **Move:** Confirm the project the app reads is the project the migration will write to (P3).
- **Expect:** `check-env` prints `match` for `NEXT_PUBLIC_SUPABASE_URL` against `DATABASE_URL`. The JWKS address returns at least one key with `"alg":"ES256"`. After the migration (M08), the `schema_version` row reads back through the app's database client with the expected version.
- **Failure signal:** `mismatch`. An empty key list. A `schema_version` that the app's client can't see.
- **Most likely failure:** The two values name different projects, because one was copied from an older project. Auth works, the migration succeeds, and the app reads an empty schema. The ledger already confirmed the signing key (L7), email confirmation off and an empty Pro project (L6), so those are no longer the likely failures.
- **Counter-move:** Stop on `mismatch` and ask the operator to correct `.env`. Change no project setting. Second order: `match` but the schema version doesn't read back: the migration ran against a pooler or schema the client doesn't use; report both connection hosts (not credentials) and stop. Third order: none.
- **Forks (T5):** Branch on the stage that failed, and leave the settings L6 and L7 confirmed as they are. If you observe a connection error from the migration, it is the connection stage: report the sanitized error category (refused, auth failed, timeout). If you observe sign-up returning a user with no session, it is the sign-up stage: report it; do not assume the confirmation setting changed. If you observe 401 on a protected request, it is the request stage: check first whether the Bearer header was sent, then the verification.
- **Gate (simulated):** `check-env` prints `mismatch`. Recovery: the operator fixes `DATABASE_URL`, the check prints `match`, and only then does the migration run.

## Phase 1 — Brief and staged spawn

### M04 — The tech-lead brief

- **Move:** The main session invokes `tech-lead` and prints its brief.
- **Expect:** The brief names the three stages in order, the repo root as project root, `evals/` and the eval plan as stage 1 work, the R19 triggers, and `401 not_signed_in`. `grep -c "not_signed_in"` on the brief, or on the contract it points to, is at least 1, and the brief nowhere says `unauthorized`, `server/` or `client/`.
- **Failure signal:** "Spawn backend and frontend in parallel", `server/`, or "other loops can be stubbed" with no exception for R29–R31.
- **Most likely failure:** A tidy generic brief that recommends the parallel spawn. `tech-lead` reads four files and not the stories or the eval plan.
- **Counter-move:** The command ignores the brief's spawn order whenever `docs/scope.md` has a "Build stages" section, so a generic order does no harm. The main session still checks the brief against the list above. Second order: the brief resolves the wrong folders; stop with `BUILD_BRIEF_NEEDED`. Third order: none.
- **Forks:** If you observe a brief with the right folders and any spawn order, proceed to the staged build. If you observe `server/` or `client/`, stop with `BUILD_BRIEF_NEEDED`. If you observe `unauthorized` as the 401 code anywhere in the brief, correct it in each stage's spawn prompt and proceed.
- **Gate (simulated):** The brief says to spawn both engineers at once. Recovery: the command prints `Spawning backend-engineer for stage backend-1.` and nothing for the frontend; the staged section governed.

### M05 — The scaffold, and where the app lives

- **Move:** Backend stage 1 scaffolds by hand at the repo root.
- **Expect:** Exactly one `package.json`, at the root, with `"type": "module"`. `app/layout.js`, `lib/`, `evals/`, `scripts/` and `migrations/` exist at the root, and no `app/app/`. `git status --porcelain` lists none of them, because `.gitignore` covers them (P4). `git diff --cached --name-only` is empty.
- **Failure signal:** `app/app/api/`, a second `package.json`, or any generated path in `git status`.
- **Most likely failure:** A generated file lands outside the ignore list, for example a `postcss.config.mjs`, `jsconfig.json` or `eslint.config.mjs` at the root, and shows as untracked in a public repo.
- **Counter-move:** Before the stage is accepted, run `git status --porcelain` and compare with the pre-build listing. Any new untracked path is added to `.gitignore` by the main session and named in the stage record. Nothing is committed during the build, and no eval PDF is committed here (L3). Second order: the linter or Tailwind scans `examples/` and `presenter/`; exclude them. Third order: a commit hook fires; there is none configured for this repo, and the check is `git log -1` unchanged at the end of each stage.
- **Forks:** If you observe a new untracked path after scaffolding, add it to `.gitignore` and continue. If you observe a staged file, unstage nothing yourself: stop and tell the operator. If you observe `app/app/`, the stage failed: it is a failed attempt, not a reporting defect.
- **Gate (simulated):** `git status --porcelain` shows `?? jsconfig.json`. Recovery: `/jsconfig.json` is added to `.gitignore`, the listing is clean, and the stage proceeds.

### M06 — Backend stage 1, interrupted

- **Move:** The main session spawns `backend-engineer` for `backend-1`: scaffold, migration, extraction module, `evals/`.
- **Expect:** The reply's first line is exactly `Backend stage 1 complete. Scaffold, migration, extraction and evals are built.`, followed by `Scorecard:` reading PASS with exit code 0 and `Files:`. The status file has `build.stages["backend-1"].status: "done"`, `attempt: 1`, and `eval_runs_used` equal to the line count of `evals/runs.log`.
- **Failure signal:** A reply with no scorecard. `status: "running"` in the status file with no session alive.
- **Most likely failure:** The session is interrupted after the stage started. On resume the root folder exists with a scaffold and half an eval. The old kit would have skipped a "done" backend because its directory existed, or re-run it and spent eval runs.
- **Counter-move:** Resume verifies the stage's outputs before skipping it: the listed files exist and `evals/runs.log` has a completed PASS line. `running` with missing outputs means re-spawn the same stage, which builds on what exists. An interruption is not a failed attempt, so `attempt` stays at 1. Second order: the re-spawned stage reruns the eval; each run is counted in `evals/runs.log`, and the limit of 10 holds across the interruption. Third order: the count reaches 10 mid-stage; `run.js` exits 3 and the command stops with `EVAL_LIMIT_REACHED` (AC4).
- **Forks:** If you observe `status: "running"` and the outputs incomplete, re-spawn `backend-1` at the recorded attempt and effort. If you observe `status: "running"` and every output present with a PASS line in `runs.log`, ask the same agent once for its completion reply; if it can't be continued, accept on the evidence and record why. If you observe a FAIL scorecard, it is a failed attempt: `BUILD_NEEDED`.
- **Gate (simulated):** The session dies after the migration ran and before `evals/` was finished. Recovery: on resume the command prints `Resuming from phase: build`, finds `backend-1` running with `evals/run.js` missing, re-spawns it at attempt 1, and the migration's second run changes nothing (M08). One eval run is used, not two.

### M07 — The framework version (amended)

- **Move:** In backend stage 2, write the first route handlers with a path parameter.
- **Expect (T1):** With two different statements created, `GET /api/statements/<id A>` returns a body whose `id` is A and `GET /api/statements/<id B>` returns B. An absent UUID returns `404 not_found`. With no token, the same path returns `401` with `"error":"not_signed_in"`.
- **Failure signal:** Both ids return the same record, or every id returns 404.
- **Most likely failure:** The handler reads `params.id` directly, and the installed Next.js makes `params` a promise, so the id is undefined.
- **Counter-move:** Read the version from `node_modules/next/package.json` and follow it (`const { id } = await params`). Second order: pinning an older major version is acceptable; record it in `docs/decisions.md`.
- **Forks:** If you observe an undefined id in the server log, await `params`. If you observe a config-key error at start, read the installed version's notes; do not guess.

## Phase 2 — Backend

### M08 — Migration and the append-only audit log (R19)

- **Move:** `npm run migrate` creates the schema, the audit triggers, the `amount_at_posting` trigger, row-level security, the indexes, the functions, `schema_version` and the storage bucket.
- **Expect (S13, S14):** A second run exits 0 and changes nothing. A `node` test script inserts a made-up audit entry with a known id, then tries `UPDATE`, `DELETE` and `TRUNCATE`, each in its own transaction that is rolled back; each raises an error; afterwards a `SELECT` by that id returns one row, unchanged. A REST read of any table with the publishable key returns no rows.
- **Failure signal:** Any of the three statements succeeds. The test reports "0 rows affected" and calls it a pass. "trigger already exists" on the second run.
- **Most likely failure:** The test runs on an empty table. `UPDATE ... WHERE id = ...` affects zero rows, raises nothing, and is read as a refusal. Or all three statements run in one transaction, so the second and third "fail" only because the transaction is already aborted.
- **Counter-move:** The made-up entry and the one-transaction-per-refusal rule, as the contract states. Second order: `TRUNCATE` succeeds because only row triggers exist; add the statement-level `BEFORE TRUNCATE` trigger and the revoke, then retest all three. Third order: the refusal still fails after the repair: abort (AC3).
- **Forks:** If you observe a refusal missing, repair the trigger and retest all three (it is repairable, not an abort). If you observe tables in `public` that the migration did not create (no matching `schema_version`), stop: unknown ownership (AC3). If you observe our own tables from a first run, that is expected: the second run passes them.
- **Gate (simulated):** `TRUNCATE` succeeds inside its transaction, which is rolled back, so the made-up entry survives. Recovery: add the `BEFORE TRUNCATE` trigger with `CREATE OR REPLACE`, rerun the migration, rerun the three tests: three errors, entry present.

### M09 — Transactions, including confirm-import

- **Move:** Write each multi-write action as one Postgres function called through `rpc`: edit, void, post, post-all, discard, confirm-import, and the read's final save.
- **Expect:** `SELECT proname FROM pg_proc` lists all seven. With the audit insert forced to fail inside confirm-import (a test hook that raises), the statement's summary status is still `mismatch` and `blocks_posting` is still true afterwards.
- **Failure signal:** A status of `confirmed_anyway` with no audit entry. A ledger row changed with no entry.
- **Most likely failure:** Confirm-import is left as two `supabase-js` writes in the route handler, because the original ledger item listed only edit, post, discard and void. The status flips, the audit insert fails, and posting unlocks with no reason on record.
- **Counter-move:** Confirm-import is a function too (S2, L9 as amended): lock the statement, recompute the figures, write the audit entry, set the status. Second order: the function isn't re-runnable in the migration; use `CREATE OR REPLACE`. Third order: none.
- **Forks:** If you observe any multi-write action as two awaits in a handler, it is a contract failure: send it back to backend stage 2. If you observe all seven functions, proceed.
- **Gate (simulated):** The forced audit failure leaves the status at `confirmed_anyway`. Recovery: move both writes into the function, rerun: status stays `mismatch`, and a normal confirm writes exactly one entry.

### M10 — Upload and the file-hash duplicate

- **Move:** `POST /api/statements` checks the header, the size and the page count, hashes the bytes, stores the file at its own path and creates the record.
- **Expect:** 201 for a new file. `409 duplicate_statement` when the same user has it at `ready`. 200 with the existing record when it is at `uploaded`, `reading` or `failed`. 201 after a discard. 201 for a second user uploading the same bytes. Two different files both named `statement.pdf` are stored at two different paths, each `<user_id>/<statement_id>.pdf`, and each opens as itself through `GET /api/statements/{id}/file`. A PDF of 101 pages returns `400 too_many_pages` and stores nothing.
- **Failure signal:** A 500 with "duplicate key value". The second same-named file overwrites the first. A second user gets 409.
- **Most likely failure:** The storage path is built from the user id and the file name. A second upload of a different file with the same name replaces the first file, and the first statement's **Open statement** now shows the wrong PDF.
- **Counter-move:** The path comes from the statement's own id (D8). Second order: two uploads of identical bytes both pass the lookup; the loser of the unique insert removes only the file it just stored, rereads the winner and answers by the winner's status. Third order: none; a timed test of that race was turned down with the operator's sign-off.
- **Forks:** If you observe two same-named files at one path, the stage fails this move: fix the path. If you observe a 500 on a repeated upload, the conflict branch is missing: return the existing record. If you observe 409 for a second user, the index lacks `user_id`.
- **Gate (simulated):** QA uploads `a/statement.pdf` then `b/statement.pdf`, two different files, and opening the first returns the second's bytes. Recovery: the path fix, then the same test: two paths, two different hashes on download.

### M11 — The extraction module (R1, R30, R34)

- **Move:** Write `readStatementHeader` and `extractStatement` in `lib/extraction/index.js`, reading in page ranges with the whole PDF attached.
- **Expect:** `node -e "import('./lib/extraction/index.js')"` exits 0. On C04 the module returns exactly 25 rows with distinct `(page, line)` keys. For every physical page of every case the reply held rows or the "no transactions on this page" marker. A reply with `stop_reason` other than `end_turn` throws `ExtractionError`. The unit test with `no_summary` and `could_not_run` both forced reports `unverified: true`.
- **Failure signal:** 24 or 26 rows on C04. A long statement returns fewer rows with no error. "Cannot find module '@/…'".
- **Most likely failure:** The page-accounting rule is trusted too far. On a scan with no summary, the model marks a page "no transactions" wrongly, R29 has nothing to compare and R31 can't run, and the read is accepted as complete.
- **Counter-move:** That combination is flagged as unverified and blocks posting until confirmed with a reason (D3). Code counts the physical pages itself. Second order: a 101-page PDF never reaches the module, because upload refuses it (S3), so the whole-PDF-per-call rule never meets the API's 600-page limit. Third order: a 429 is retried with backoff and is not a reading failure.
- **Forks:** If you observe a page with neither rows nor the marker, fail the whole read. If you observe both checks unable to run, flag unverified and save the rows. If you observe a stop reason other than `end_turn`, including `model_context_window_exceeded`, fail the whole read.
- **Gate (simulated):** C04 returns 26 rows: the split transaction was read in both ranges. Recovery: the prompt asks only for rows whose first line starts in the range, rows are keyed by page and line; a code fix, so two clean full runs follow (M19).

### M12 — The summary check (R29)

- **Move:** Write `checkSummary` from each row's `statement_component` and signed amount, in integer cents.
- **Expect:** C09 reads `match`. With one C01 row deleted, `mismatch` with a count difference of -1. With a posted charge's sign reversed in the ledger, the statement's figures are unchanged. With a Transfer un-marked in Review, the figures are unchanged. C05's computed figures equal the worked total in `docs/eval-plan.md`: charges 1,990.82, credits -1,373.20, new balance 1,867.62.
- **Failure signal:** A one-cent mismatch on a correct statement. A figure that moves after a ledger edit or an exclusion change.
- **Most likely failure:** The check derives "payment" from `exclusion: transfer` and direction from the live `direction`. Un-marking a Transfer, or reversing a posted row's sign, then changes the statement's totals.
- **Counter-move:** Component and `amount_at_posting`'s sign only (D4). The database refuses any change to `amount_at_posting` (L14). Second order: the generator and the check share a wrong inclusion rule and agree with each other; the eval plan's table and the hand-worked C05 total are the outside reference. Third order: a statement that prints only some figures is checked on those only.
- **Forks:** If you observe a figure change after a ledger edit, the check reads live values: fix it. If you observe C05's figures differing from the worked total, the inclusion rule is wrong in the generator or the check: compare each with the table before touching either.
- **Gate (simulated):** Reversing the sign of a posted fee credit moves 39.00 from credits to charges. Recovery: take direction from `amount_at_posting`; the test then shows no change.

### M13 — The line check (R31)

- **Move:** Read the text layer in code, match lines to rows by page and line first and content second, and write `checkLines`.
- **Expect (T4):** `pass` on C01–C06, C08 and C09 with a correct extraction, `could_not_run` on C07. With a missed line present and the summary matching, `checks.summary.blocks_posting` is false and a ready row's `can_post` is true. After adding a row from one of two identical missed lines, exactly that line's id is gone and the other remains.
- **Failure signal:** A row blocked with only a line flag. Both identical missed lines cleared by one repair, or neither.
- **Most likely failure:** The move's old belief: that a missed line always blocks through R29. A bad text match on a correct extraction leaves the totals matching, and the engineer wires the flag to block posting "to be safe", which stops the core loop on a false flag.
- **Counter-move:** Flags stay visible and never block on their own; only a totals mismatch or an unverified import blocks. Second order: the PDF text library breaks under the bundler; list it as a server external package. Third order: the check re-parses the PDF on every poll; save the text lines at read time.
- **Forks:** If you observe `can_post: false` with `blocked_reasons` naming only a line flag, that reason doesn't exist in the contract: remove the block. If you observe false missed lines on C02 or C04, tune the matcher before stage 1 is accepted. If you observe missed-line ids that change after a repair, derive them from page and line.
- **Gate (simulated):** Repairing the first of two identical 9.99 charges clears both missed lines, because matching was by content. Recovery: the repaired row stores the line's page and line (D5) and matching uses them first: one cleared, one left.

### M14 — Vendor rules, the category call and finance charges (R6, R9, R10, R36, R37)

- **Move:** Apply rules by `vendorKey`, send the category call, pre-mark payments, gas and car repairs, and handle finance charges by the card's answer.
- **Expect (D1):** On C06, `category_request` contains both Amazon Marketplace rows and no rule-hit row and no finance charge. Both come back `MODEL`. Every rule-hit row is `RULE` with its rule's category. `vendorKey("Google-Ads")` returns `google ads`.
- **Failure signal:** A Varies row with no category, or marked RULE. A rule-hit row marked MODEL.
- **Most likely failure:** The Varies vendor is filtered out with the rule-hit vendors, because it has a rule record. Its rows arrive uncategorized, R10 fails, and no prompt change can fix a row that was never sent.
- **Counter-move:** The filter is "has a category rule", not "has a rule record". Second order: the model cleans "GOOGLE *ADS8812" to "Google"; the prompt carries the saved names, and C06's named rows are an exact bar, so one miss fails the eval. Third order: the engineer adds code patterns that mention the eval's issuer names; the tutor reads the extraction code for that after stage 1.
- **Forks:** If you observe a Varies row missing from `category_request`, fix the filter. If you observe one vendor cleaned two ways across runs, strengthen the saved-names instruction, then two clean runs. If you observe extraction code naming an eval issuer or a layout letter, flag it to the tutor.
- **Gate (simulated):** C06 fails: both Amazon Marketplace rows come back with `category_id: null`. Recovery: the filter fix, a code change, so two clean full runs in a row.

### M15 — The extract endpoint (R30)

- **Move:** `POST /api/statements/{id}/extract` starts an attempt, reads the header, refuses a duplicate, reads the rows, and calls the final-save function.
- **Expect:** While it runs, `GET` shows `reading`, a non-null `attempt.id` and rising progress. For a known card-and-period duplicate the module's row-reading call count is 0, the response is `409 duplicate_statement`, and the record reads `failed` with `error_code: "duplicate_period"`. A statement whose attempt started more than 10 minutes ago reads `failed` with `error_code: "reading_interrupted"`. A write carrying an old attempt id changes zero rows.
- **Failure signal:** A statement at `reading` forever. Rows on a `failed` statement. Two `ready` statements for one card and period.
- **Most likely failure:** A stalled read wakes after a retry finished and writes its stale rows or its failure over the good result.
- **Counter-move:** Every progress write, failure write and final save is conditioned on the attempt being current and the status `reading` (D8). Second order: two different PDFs for one card and period both pass the early check; the unique index on card and period for ready statements makes the second final save roll back and fail as `duplicate_period`, and discarding the winner frees the period. Third order: the user answers the card question in another tab during the read; the final save rechecks the answer inside its transaction.
- **Forks:** If you observe a `reading` status older than 10 minutes, treat it as failed and allow a retry or a discard. If you observe a late write succeeding, the attempt condition is missing. If you observe a unique-index error surfacing as a 500, map it to the `duplicate_period` failure.
- **Gate (simulated):** The dev server restarts mid-read and the statement sits at `reading`. Recovery: after 10 minutes any endpoint that meets it saves it as failed with "Reading was interrupted. Try again.", `/review` lists it above the queue with **Try again**, and the retry gets a new attempt id.

### M16 — Review rows, posting and discard (R5, R8, R10, R12)

- **Move:** Build the Review-row endpoints, post, post-all and discard, as functions where they write more than once.
- **Expect (D2):** For a vendor with no rule: change the category, choose **Just this once**, fetch the row again (`rule_choice` reads `just_this_once`), post, and `GET /api/vendor-rules` returns the same list as before. With a finance-charge row on an unanswered card and a hand-picked category, `can_post` is false with `waiting_on_card_question`.
- **Failure signal:** A new rule after a Just-this-once post. A ledger row whose statement is `discarded`. A finance charge posted before the card was answered.
- **Most likely failure:** The save-on-post rule fires for a new vendor after **Just this once**, because the choice lived only in the browser and was gone after a reload.
- **Counter-move:** The choice is stored on the row and posting skips the rule step when it is `just_this_once`. Second order: a second tab deletes a row or discards the statement between the readiness check and the write; post and post-all lock the statement and recheck readiness and totals inside the transaction. Third order: post-all stops partway; the reply lists exactly what posted and what was skipped.
- **Forks:** If you observe a rule created by a Just-this-once post, the stored choice isn't read at posting. If you observe a posted row on a discarded statement, the lock or the recheck is missing in the function: the tutor reads it. If you observe a finance charge posting on an unanswered card, the block reads the row's marker, not the card.
- **Gate (simulated):** QA's D2 test finds one new rule. Recovery: persist `rule_choice`, read it in the post function, rerun: the rules list is byte-for-byte the same before and after.

### M17 — Ledger edit, void and history (R16–R22)

- **Move:** Build the ledger reads, the edit and void functions, the history and the summary.
- **Expect:** An edit of two fields writes two entries with one reason. Sending `240` for a stored `"240.00"` returns `400 no_changes` and writes nothing. A void row is in the list and out of `total`. Editing a void row returns `409 row_is_void`. `DELETE` returns 405. The edit function's source contains a row lock (`FOR UPDATE`) and reads old values after it.
- **Failure signal:** An entry with old and new values equal. Two entries for one field with the same old value.
- **Most likely failure:** Two edits read the row at A and each log "A to B" and "A to C", so the history skips a step. An edit based on a pre-void read lands after the void.
- **Counter-move:** The edit and void functions lock the row, take old values from the locked copy and refuse a void row (D8). The tutor verifies this by reading the functions; no timed test. Second order: totals computed in four places drift; compute them in one function. Third order: summing rounded month figures differs from summing rows by a cent; sum cents.
- **Forks:** If you observe no `FOR UPDATE` in the edit or void function, send it back. If you observe an entry logged for an unchanged value, normalise before comparing. If you observe the Year total differing from the sum of months, sum in cents from rows.
- **Gate (simulated):** The tutor's read finds the edit function selecting old values before taking the lock. Recovery: lock first, then select; the read confirms the order.

### M18 — Exports (R23–R26) (amended)

- **Move:** Build the .xlsx and the year-to-date CSV as streamed downloads.
- **Expect (T2):** With rows in January, February and March, one of them a refund, one void, and one note holding a comma, a double quote and a line break: exporting January and March gives an .xlsx with exactly two month tabs plus Summary, no February row, and totals equal to the ledger's for those two months. The CSV, parsed by a CSV library, has the same number of records as non-void rows plus total lines, and the note comes back intact as one field. With no `year`, the CSV covers the newest year with posted rows. The file-name date is today in `APP_TIME_ZONE`.
- **Failure signal:** A February row in a January-and-March file. A CSV whose record count is off by one. A date one day ahead in the evening.
- **Most likely failure:** The file name's first-to-last range drives the query, so the month between is included.
- **Counter-move:** Query by the chosen months, name by first and last. Quote commas, quotes and line breaks, doubling quotes. Second order: the spreadsheet library writes only to a path; choose one that writes to a buffer.
- **Forks:** If you observe an unchosen month in the file, fix the query. If you observe a split record in the parsed CSV, fix the quoting. If you observe `nothing_to_export` on a ledger with rows, check the default year.

### M19 — The gold eval (R32, R33)

- **Move:** Write nine answer keys, `generate.js`, the PDFs and `run.js` with the scorecard, the checks of the checks and `evals/runs.log`.
- **Expect:** `node evals/generate.js` on a key with a one-cent imbalance exits non-zero, names the key, and leaves every existing PDF's checksum unchanged (S7). `npm run eval` prints one line per case, PASS, then elapsed time, request count and exit code 0, and adds one completed line to `evals/runs.log`. Each of the three wrong inputs (a refund marked Transfer, one C06 source flipped, one finance label removed) makes the scorer exit non-zero on its own (S4). `node evals/run.js --checks-only` exits 0 and adds no line.
- **Failure signal:** A scorecard with no final three lines. Transfer marking at 100% while a refund is marked Transfer. Category agreement that rises when a hard row is excluded.
- **Most likely failure:** The scorer is built, and wrong. Its denominators come from predicted values, so marking every credit Transfer scores 100% on Transfer, and wrongly excluded rows drop out of the category denominator.
- **Counter-move:** Denominators come from the key; a wrong Transfer mark is reported on its own line and fails the bar; the three wrong inputs prove it. Second order: a capture or exact-bar miss is fixed in code and followed by two clean full runs in a row; nobody reruns to get a pass (D6). Third order: the run count reaches 10; `run.js` exits 3, and the build stops for the operator (AC4).
- **Forks:** If you observe a capture miss or an exact-bar miss, fail the stage, keep the scorecard and the rows as evidence, fix in code, then two clean runs. If you observe category agreement from 87% to 93% with every exact bar met, run twice more and pass on two of three at 90% or above. If you observe a scorecard without the exit-code line, the run was interrupted: it counts, and it is neither a pass nor a fail.
- **Gate (simulated):** First full run: capture exact, exact bars met, category agreement 89%. Recovery: two more runs give 91% and 92%; two of three reach 90%, so it passes, with all three reported. `runs.log` holds three lines. Had the second run missed a C06 named row, the eval would have failed at once.

### M20 — Seed and demo reset (R28)

- **Move:** `npm run seed` creates the demo user and nothing else. `npm run reset-demo` retires it and creates a fresh one.
- **Expect:** After the seed, the user `demo@example.com` exists and the counts of ledger rows, Review rows and statements for it are 0. The seed's output contains the email, and `grep -c "password" ` on that output prints 0. A second seed run exits 0. Two resets in one minute both exit 0 and leave exactly one active demo user. A reset run when no active demo user exists creates one and exits 0 (T3).
- **Failure signal:** "User already registered". Sample rows after seeding. A reset that exits non-zero with no active demo user.
- **Most likely failure:** A reset retires the account and then fails to create the replacement. The next run finds no demo user to retire and stops, and there is now no demo account at all.
- **Counter-move:** The reset is safe to run again: no active demo user means create one. The retired address carries date and time. Second order: the kit's seed rule ("realistic sample rows") wins over the spec; the kit now defers to the spec, and the count check above catches it. Third order: the password is printed by a debug line; K4 forbids it and the tutor greps the scripts for `DEMO_USER_PASSWORD` used in any `console` call.
- **Forks:** If you observe rows after the seed, the seed is wrong: send it back. If you observe a failed reset, run it again before anything else. If you observe the password in any output, stop and report the file, not the value (AC7).
- **Gate (simulated):** The reset is killed after the rename. Recovery: run it again: it finds no active demo user, creates one, exits 0; the retired account's rows and audit entries are unchanged.

## Phase 3 — Frontend

### M21 — Sign-in pages, session and routes (R27) (amended)

- **Move:** Build `/signup`, `/login`, the session provider, route protection, log out and the `/auth/callback` client page.
- **Expect:** Signed out, `/` and `/review` both end at `/login`. Signed in, `/` ends at `/review`. Log out ends at `/login`. `/auth/callback` opened signed out does not redirect to `/login` before it has tried to complete, and with no code it shows "Sign-in didn't complete. Try again." (S9). No route exists under `/app/`.
- **Failure signal:** A marketing page at `/`. `/auth/callback` bouncing to `/login` at once.
- **Most likely failure:** The signed-out redirect wraps every page, the callback included, so Google sign-in returns to `/login` before the session is set. QA can't automate Google, so the operator finds it.
- **Counter-move:** The callback is exempt and waits for the session. Google stays a manual check with a click-through item.
- **Forks:** If you observe a landing page or `/app/*` routes, the agent followed the kit's defaults over the stories: send it back. If you observe the callback redirecting at once, add the exemption.

### M22 — The Review screen (R1–R10, R29–R31, R36)

- **Move:** Build upload, the reading state, the list above the queue, the banner, the card question, the table, the rule buttons, **Add row**, **Delete**, **Post**, **Post all ready**, **Discard statement**.
- **Expect:** Every `data-testid` in the stories' "Control handles" table resolves to exactly one element when its control is shown. After an upload with extract never called, a reload of `/review` shows the statement above the queue with **Read statement** and **Discard** (S5). After a failed read it shows the error message and **Try again**. On C09 the banner element holds "Statement totals match" (D7).
- **Failure signal:** An uploaded statement that appears nowhere after a reload. A spinner that never ends. No banner on a match.
- **Most likely failure:** The page resumes only statements at `reading`. One that was uploaded and never read, or that failed as a duplicate, has no Review rows and no place on screen, so the user can neither read it nor discard it.
- **Counter-move:** `/review` builds the list above the queue from `GET /api/statements`, not from the rows. Second order: after **Try again** the poll sees the previous attempt's `failed` and reports failure at once; the client waits for `attempt.id` to change. Third order: no new attempt starts; after 15 seconds the client stops waiting and shows **Try again**.
- **Forks:** If you observe an uploaded or failed statement missing after reload, the list isn't built from the statements endpoint. If you observe an instant failure after **Try again**, the client isn't comparing attempt ids. If you observe the client awaiting the extract response body, send it back: outcomes come from polling.
- **Gate (simulated):** The browser is reloaded between the upload and the extract call; the queue is empty and the statement is invisible. Recovery: build the list, reload: the file name, "uploaded" and **Read statement** show; clicking it reads the statement.

### M23 — Ledger, detail panel and export (R13–R25)

- **Move:** Build the month, Year and Summary tabs, the drill-down, the detail panel and the Export panel.
- **Expect (S6):** The ledger's first request is `GET /api/ledger/summary` with no year, and the screen opens on the `year` it returns. With no posted rows it shows "No posted rows yet" and no error. After moving a row's date from 2026-12-31 to 2027-01-01 and reloading, `years` holds 2027 and the row is on the `2027-01` tab. Downloads arrive with the contract's file names.
- **Failure signal:** An empty ledger with posted rows in an earlier year. A download that opens a JSON 401.
- **Most likely failure:** The client asks for the current year. From 1 January the ledger opens empty and the CSV says "No posted rows", and Definition of done item 3 fails on a date.
- **Counter-move:** The server resolves the year; the client never computes one. Second order: a plain link can't send the Bearer token; fetch with the header and save the blob under the name from `Content-Disposition`. Third order: a year whose rows are all void still appears, with zero totals.
- **Forks:** If you observe `new Date().getFullYear()` deciding the ledger's year, replace it with the summary's `year`. If you observe a 401 page on download, use fetch-and-save. If you observe an empty `years`, show the empty state.
- **Gate (simulated):** With the system date set past New Year in a test, the ledger opens empty. Recovery: use the summary's default; the same test opens on 2026.

### M24 — Recordable at 1920x1080 (amended)

- **Move:** Give every core-loop control its handle and lay the screens out for 1920x1080.
- **Expect (S10):** At a 1920x1080 viewport with C09 loaded, the banner, the card question and all 15 rows are inside the viewport (each element's bounding box bottom is at most 1080). `document.querySelectorAll('[data-testid]')` has no duplicate value. A Review row's id appears in its ledger row's `data-testid` after posting.
- **Failure signal:** Fifteen elements sharing one `data-testid`. A selector that needs vendor text.
- **Most likely failure:** Handles are present and identical on every row, which passes a presence check and is useless to a script.
- **Counter-move:** Row handles end with the row id, and QA checks uniqueness, not presence. The recording script is a later session (L29).
- **Forks:** If you observe duplicate test ids, send it back. If you observe a row below 1080 pixels, tighten the row height before QA.

## Phase 4 — Integration and QA

### M25 — Stage replies and resume

- **Move:** After each stage the main session checks the reply's first line and evidence, records the stage, and moves on. After `frontend`, it spawns QA.
- **Expect:** Three accepted first lines, exactly: `Backend stage 1 complete. Scaffold, migration, extraction and evals are built.`; `Backend stage 2 complete. All endpoints match docs/api-contract.md.`; `Frontend complete. All API calls match docs/api-contract.md.` Under them: `Scorecard:` (PASS, exit code 0), `Routes:` (every contract endpoint), `Screens:` (every page the stories name). The status file shows each stage `done` with its `attempt` and `effort`.
- **Failure signal:** Right work, wrong first line. A route list missing an endpoint. `BUILD_NEEDED`.
- **Most likely failure:** Stage 1 finishes its work and replies in its own words. The old kit would have printed `BUILD_NEEDED` and used up the retry that the high-effort rule counts.
- **Counter-move:** That is a reporting defect: the same agent is asked once to restate, `failure.kind` is `reporting`, and no attempt is used. A real failure (FAIL scorecard, missing routes) is a failed attempt. Second order: a stage fails twice at medium; the command stops with `BUILD_NEEDED` and says to start a new session at high effort, which resumes that stage at attempt 3 using the record in the status file (L36). Third order: on resume the files on disk disagree with the stage's recorded outputs; preserve the work, compare the inventory, recover only that stage (AC6).
- **Forks:** If you observe the files present and the reply misworded, ask for a restatement. If you observe a FAIL scorecard or missing endpoints, record a failed attempt and stop with `BUILD_NEEDED`. If you observe `attempt: 2` failed at medium, do not re-spawn in this session.
- **Gate (simulated), at each boundary:** After stage 1: the reply opens "Stage one is finished." Recovery: restatement accepted, attempt stays 1. After stage 2: the session is interrupted before the status write. Recovery: resume finds `backend-2` running, verifies every route file exists, asks for the reply, records done; no eval run is used. After frontend: `Screens:` omits `/auth/callback`. Recovery: failed attempt 1, `BUILD_NEEDED`, re-spawn at medium, attempt 2 lists it.

### M26 — QA starts the app and runs the sign-in steps

- **Move:** QA confirms its browser's abilities, starts the app, and runs the sign-in script with a fresh `qa-test-<timestamp>@example.com` user.
- **Expect (K6, K8):** QA's report names the browser path and says file upload is available, or that the scripted fallback is in use. The script starts at `/`, lands on `/login`, follows `go-to-signup`, signs up, and lands on `/review`. Then: a reload stays signed in; `/ledger` in a new tab shows without a login; after log out a direct visit to `/review` ends at `/login`; an API request with no token returns `401` with `"error":"not_signed_in"`; and QA signs in afresh before the core loop. Tests are files under `tests/`.
- **Failure signal:** A step that clicks `nav-login`. "N/A" against the contract checks. QA stopping a server it didn't start.
- **Most likely failure:** The active browser server has no file-upload action, and QA discovers that at the first core-loop step, after the sign-in steps passed.
- **Counter-move:** QA checks before any browser step. With no upload action it uses the scripted fallback (step 7b) for that step and sets the file on the real upload input. Second order: neither path works; the browser gate stays BLOCKED and the run ends `QA_NEEDED`. Third order: none.
- **Forks (T5):** Branch on the stage that failed. If you observe sign-up returning no session, report the sign-up stage; change no project setting. If you observe 401 on the first API call after sign-in, check that the Bearer header was sent before suspecting verification. If you observe no upload action and no working script, report BLOCKED.
- **Gate (simulated):** The capability check finds no `browser_file_upload`. Recovery: QA runs the Playwright script for the upload step, the real input receives C09, and the report records "scripted fallback" beside that step.

### M27 — QA drives the core loop, as two users

- **Move:** QA runs its API tests as its own `qa-test-*` user, then walks Definition of done item 3 as the demo user on C09, then runs `npm run reset-demo` (K7, L32 as amended).
- **Expect:** The API tests' requests carry the QA user's token only. The demo walk is `node --env-file=.env tests/demo-walk.mjs`, which reads the password from the environment so QA never handles it; it exits 0 with one PASS line per step: sign in, upload, answer **Yes**, review, post, ledger, edit with a reason, void, .xlsx, CSV. Afterwards `reset-demo` exits 0 and the new demo user has zero statements.
- **Failure signal:** "This statement was already imported" on the walk's upload. The demo user's token in an API test. A walk reported as passing with no script output.
- **Most likely failure:** QA's API tests upload C09 as the demo user first, so the walk's upload is refused as a duplicate.
- **Counter-move:** Two identities, as the kit now states. Second order: the reset is skipped and the operator's first demo upload is refused; the reset is a required line in QA's report, and the operator confirms it in his manual test. Third order: the reset fails; run it again (M20).
- **Forks:** If you observe a duplicate refusal on the walk's upload, run `reset-demo`, then walk again. If you observe a walk step failing, report that step as fail with the script's output. If you observe no reset line in the report, the run is not ready (M29).
- **Gate (simulated):** The walk fails at upload with the duplicate message, because an earlier QA attempt had walked already. Recovery: reset, rerun the walk: ten PASS lines, then reset again.

### M28 — QA checks the database rule and runs the eval

- **Move:** QA runs the R19 refusal test (M08's script) and the eval, by the repeat rule.
- **Expect:** Three refusals, each in its own rolled-back transaction, and the made-up entry present afterwards. For the eval: `eval_runs_used` read from `evals/runs.log` before the run; the scorecard with its final elapsed time, request count and exit code; all nine case lines in the report.
- **Failure signal:** A scorecard cut off before the exit-code line. "PASS" reported from a partial run. An eleventh run started.
- **Most likely failure:** QA fixes a failing test in the implementation, as the kit allows, and reports the earlier results. The scorecard and the browser evidence then describe code that is no longer the delivered code.
- **Counter-move:** After any fix QA reruns the affected tests and reports against the fixed code; a fix that touches extraction triggers a fresh eval under the repeat rule (K3). Second order: the eval's shell call is cut short; start it in the background writing to a file, and treat a scorecard without the exit-code line as interrupted, which counts as a run. Third order: the run count is at 10; stop for the operator (AC4).
- **Forks:** If you observe a capture or exact-bar miss, the build fails: keep the evidence, do not rerun. If you observe category agreement from 87% to 93% with exact bars met, run twice more. If you observe `run.js` exit code 3, stop with `EVAL_LIMIT_REACHED`.
- **Gate (simulated):** QA patches the line matcher to clear a false flag on C02. Recovery: the fix touches extraction, so QA runs the checks of the checks and a fresh full eval, twice clean, and reports "Reruns after fixes" with both scorecards.

### M29 — The QA report and the readiness decision

- **Move:** QA replies `QA complete. Report follows.` with its report. The main session derives readiness from the evidence.
- **Expect (K2, K5, S8):** The report has the sections Criteria checklist, Eval cases, Definition of done and Manual checks. Every story US-01 to US-35 and US-43 has one result: pass, fail, untested or not built. US-03, US-04, US-31 and US-32 each have their own result. Nine eval case lines. Four Definition of done decisions. Manual checks list Google sign-in and opening the .xlsx in Google Sheets as untested, each with a click-through item, and R23 passes on the export criteria alone.
- **Failure signal:** A report by the kit's old sections with no story ids. "Ready to demo: YES" written by QA. A missing scorecard beside a YES.
- **Most likely failure:** Every R traces to a passing story while a Must-have with no R-number fails, for example US-04's direct visit after log out, and the build is called done.
- **Counter-move:** Every Must-have is gated on its own result, and readiness is derived: any missing mandatory result, a blocked core-loop step or an absent scorecard gives `QA_NEEDED`, no launch, and a baseline left unfinished. Second order: a Should-have that wasn't built is "not built" and doesn't fail the run. Third order: the tutor re-traces R1–R37 against the report before anything is released.
- **Forks:** If you observe any Must-have at fail, or any mandatory result missing, print `STATE: QA_NEEDED` and do not launch. If you observe only manual checks at untested, the run can be ready. If you observe QA declaring readiness itself, ignore the declaration and derive it.
- **Gate (simulated):** The report has eight eval case lines; C07's is missing. Recovery: readiness is NO, `QA_NEEDED`; QA is re-spawned, reports the ninth line from the same scorecard, and readiness is derived again.

### M30 — Launch and a clean demo

- **Move:** Step 11 starts the app. The operator runs `npm run reset-demo`, then tests by hand.
- **Expect:** The launch block prints the URL, the demo email and `password: see DEMO_USER_PASSWORD in .env`. `credentials.password` in the status file is `null`. After the reset, signing in as the demo user shows an empty queue, and uploading C09 shows the card question for 4821.
- **Failure signal:** `LAUNCH_FAILED`. A password in the terminal or the status file. "This statement was already imported" on the operator's first upload.
- **Most likely failure:** The operator's browser is still signed in to the retired demo account from an earlier session, so the screen shows old rows after a reset.
- **Counter-move:** The operator logs out and signs in afresh after each reset. Starting each recording take in a clean browser context belongs to the recording script, a later session (deferred, L29). Second order: a leftover server holds port 3000; the kit stops nothing it didn't start, and the operator starts the app by hand. A probe that identifies the app on the port was turned down: a wrong page is obvious at once to a person. Third order: none.
- **Forks:** If you observe a duplicate refusal on the first demo upload, run `reset-demo`, sign in afresh, and upload again. If you observe old rows after a reset, log out and sign in. If you observe a password anywhere in output, stop (AC7).
- **Gate (simulated):** The first demo upload is refused as a duplicate: QA's reset line was in the report but the reset had failed silently. Recovery: run the reset, confirm exit 0 and zero statements for the demo user, sign in afresh, upload: the card question appears.

## Abort conditions (Appendix B)

The executor stops and reports. It does not counter-move. This is the amended set: the red-team attacked all nine Stage 2 conditions, three were replaced (the "Was" column), and five stand with small changes.

| # | Was | Observation | Why it cannot be recovered locally | What to report |
|---|-----|-------------|------------------------------------|----------------|
| AC1 | A1 | Any of the seven spec files, `eval-plan.md` included, is missing or empty after the run starts, and no outside copy exists | The spec is gitignored or untracked. There is nothing to rebuild from | Which files are gone, and the command line that was run |
| AC2 | A2 | No Anthropic API key in the environment, or the key is refused, or `claude-sonnet-5-5` is not available to it | R1, R33 and Definition of done items 2 and 3 need the real model. A stub would fake the result | The error text and the model id tried. Do not substitute another model |
| AC3 | A3, A4 | The database holds tables of unknown origin (not created by our migration, no matching `schema_version`); or the connection lacks the privilege to create a trigger or revoke rights; or an `UPDATE`, `DELETE` or `TRUNCATE` refusal still fails after the trigger was repaired and retested. Tables our own migration created are expected and pass. A faulty trigger is repairable: fix it, then retest all three refusals | Unknown tables may be someone else's data. Without the privilege, or with a refusal that survives a repair, R19 can't be met by the database | The table names found, or the exact SQL and the reply. Drop nothing |
| AC4 | A5 | Any capture miss: the current build fails, its evidence (the case, the missed and invented rows, the scorecard) is kept, and the repeat rule in `docs/eval-plan.md` applies (a code fix, then two clean full runs). And: `evals/runs.log` reaches 10 full runs, even in the middle of a two-run or three-run sequence | A hard gate passed by repetition isn't a gate, and the operator set the limit | The case and rows; or the run count, the scorecards so far, and `STATE: EVAL_LIMIT_REACHED` |
| AC5 | A6 | Meeting a requirement would mean changing a response shape, adding an endpoint, or reading a file in the statements folder of an earlier private prototype's clone, or its `.env` | The contract may not change during a build, and real card data may never enter the repo | The requirement, the conflict, and the smallest spec change that would resolve it |
| AC6 | A7, A8 | On resume, the files on disk collide with a stage's recorded outputs (two scaffolds, or a stage's files overwritten by another), and comparing the stage's file inventory doesn't settle which is right | Guessing destroys work. No destructive reset is prescribed: `--rebuild` deletes nothing at the repo root | The two file inventories and the stage id. Preserve everything, then recover only that stage with the operator |
| AC7 | A9 | Any step would write real card data, a key, the demo password or a personal address into a tracked file, a report, the status file or terminal output | The repo is public, and transcripts persist | The file or output and the value's kind, never the value |
| AC8 | A7 | Two spec files, or two lines in one, disagree in a way that changes stored data: a table, a column, a constraint, or the rows of an answer key or the seed | A guess becomes a database shape and committed test data, and every later stage builds on it | Both lines with their file and line number, and the two readings. Change neither |

## Routing log

One row per phase. The first seven are the Stage 2 session. The rest are Stage 4, on 2026-12-21.

| Phase | Model | Effort | Why that tier |
|---|---|---|---|
| Skill load, read the three stage references | Fable 5.2, inline | Session level, unchanged | Three short files that direct everything after. Not worth a handoff |
| Kit reconnaissance: `stacks.md`, `sprint-zero.md`, four agent files (about 100 KB) | Opus 5.5, `opus-specialist` | Medium | Cross-file reading that needs judgment about what is load-bearing. Independent of the spec read, so it ran in parallel and kept the kit text out of the main context |
| Spec read: scope, contract, PRD, stories, decisions, eval plan, reference brief | Fable 5.2, inline | Session level | The wargame turns on exact wording (status values, labels, error codes). A summary from another model would have dropped the details the findings came from |
| Local checks: env template, tooling, ports, gitignore | Fable 5.2, inline | Session level | Two shell calls. Delegating would cost more than doing |
| Review of the kit report | Fable 5.2, inline | Session level | One search to confirm the claims the wargame leans on hardest. All held |
| Stage 1.5, mission brief | Fable 5.2, inline | Session level | A dependent step on the same spec read |
| Stage 2, wargame and ledger | Fable 5.2, inline | Session level | The skill asks for the strongest available model in a context that never saw the drafting. One dependent chain of judgment |
| Stage 4: read the order, the skill references, the ledger, the wargame, the red-team report and the six spec files | Fable 5.2, inline | Session level, unchanged | Every later edit cites exact wording and line numbers across these files. A summary would have lost them |
| Stage 4, step 1: four ledger amendments | Fable 5.2, inline | Session level | One scripted edit and a check that the 36 Resolved lines were untouched |
| Stage 4, step 4: kit edits (K1–K8 and the kit side of the ledger and notes) and the log | Opus 5.5, `opus-specialist` | Medium | Six kit files that don't depend on the spec edits, so it ran in parallel and kept about 1,500 lines of kit text out of the main context. It needed judgment to keep the kit generic. Its report was reviewed inline against the done-when checks |
| Stage 4, step 3: fold 73 items into the six spec files | Fable 5.2, inline | Session level | One dependent chain: the contract, the stories, the eval plan and scope must agree field for field, and several word-for-word texts had to land exactly |
| Stage 4, step 2: re-wargame the named moves and the abort conditions | Fable 5.2, inline | Session level | The skill gives simulation to the strongest model, and each move had to match the spec and kit text just written |
| Stage 4, steps 5 and 6: the disposition table and the success-criteria check | Fable 5.2, inline | Session level | Final review of delegated and inline work, with line citations checked by script |
| Stage 4 fix pass: seven tutor fixes (F1–F7), `scripts/check-env.js`, citation repair | Fable 5.2, inline | Session level, unchanged | One dependent chain of small word-for-word edits across nine files, with citations that move as each edit lands. A handoff would cost more than the edits |
| Stage 4 fix pass 2: six approved edits (G1–G6) and citation repair (G7) | Opus 5.5, inline | Session level, unchanged | Six small word-for-word edits and nine one-line citation shifts in one dependent chain. A handoff would have cost more than the work |

Not done, by instruction: nothing was built, `/sprint-zero` and the writer commands were not run, `.env` was not read, and nothing was committed.
