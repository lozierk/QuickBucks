# Red-team disposition — quickbucks-mvp

Appendix C of the final PRD. One row per finding in `wargames/quickbucks-mvp-redteam.md`, in that file's order: 57 findings, verdict REWORK. The operator approved every disposition on 2026-12-21. Ids such as D8, S3 and K1 are from the Stage 4 integration order; L-ids are ledger items.

Dispositions: **amended** (the spec, the kit or the battle plan changed), **downgraded and amended** (a BLOCKER the operator signed off as lower, with a guard added), **rebutted** (not changed, with the reason), **deferred** (to a later session). No BLOCKER is rebutted. Finding 10 is amended; within it, only the request for a timed concurrency test was turned down, with the operator's sign-off.

File names are short: `contract` is `docs/api-contract.md`, `stories` is `docs/user-stories.md`, `scope` is `docs/scope.md`, `eval-plan` is `docs/eval-plan.md`, `decisions` is `docs/decisions.md`, `prd` is `docs/prd.md`, `plan` is `wargames/quickbucks-mvp.md`, `command` is `.claude/commands/sprint-zero.md`, `qa` is `.claude/agents/qa-engineer.md`, `backend` is `.claude/agents/backend-engineer.md`, `frontend` is `.claude/agents/frontend-engineer.md`.

| # | Finding | Severity | Disposition | Where it landed, or the rebuttal reason |
|---|---------|----------|-------------|------------------------------------------|
| 1 | M01 baseline guard: the seventh file, `eval-plan.md`, can be missing | BLOCKER | amended (P1) | plan:19 (M01 checks all seven files and a fresh backup); plan:329 (AC1) |
| 2 | M02 env names can't be checked before the scaffold without reading `.env` | BLOCKER | amended (N1, P2) | plan:29 (M02); contract:847 and contract:854; scope:71; command:199 |
| 3 | M03 auth and database can point at two projects | BLOCKER | amended (P3) | plan:39 (M03); contract:847 (match or mismatch) and contract:854 (schema version read back) |
| 4 | M04 the 401 code differs between kit and contract | DEGRADED | amended (S1) | contract:18 and contract:21; backend:61 and backend:70; qa:125; plan:51 (M04) |
| 5 | M05 ignore patterns leave generated code publishable | BLOCKER | amended (N3, P4) | `.gitignore`:36; scope:75; plan:61 (M05); eval-plan:29 (no eval PDF committed here) |
| 6 | M06 an interrupted backend is skipped or reruns the eval | BLOCKER | amended (K1) | command:351 (staged build) and command:26 (resume verifies outputs); scope:55; plan:71 (M06) |
| 7 | M07 a handler that ignores the path parameter passes both tests | DEGRADED | amended (T1) | plan:81 (M07: two records fetched by id, an absent id, the signed-out path) |
| 8 | M08 the R19 test proves nothing on an empty table | BLOCKER | amended (S13) | contract:741; plan:92 (M08) |
| 9 | M09 confirm-import can unblock posting without its log entry | BLOCKER | amended (S2) | contract:432; `wargames/ledger.md`:56; plan:102 (M09) |
| 10 | M10 concurrent uploads and same-name collisions | BLOCKER | amended (D8) | contract:336 (own storage path, kept as a BLOCKER, tested by QA) and contract:335 (identical bytes answered with the existing record); plan:112 (M10). The timed concurrency test is turned down with the operator's sign-off: decisions:235 |
| 11 | M11 a 601-page PDF fits the size limit and breaks the read | BLOCKER | amended (S3) | contract:326 and contract:333; plan:122 (M11) |
| 12 | M11 a scan with no summary has no backstop | BLOCKER | amended (D3) | scope:108; contract:170 and contract:356; eval-plan:135; plan:122 (M11) |
| 13 | M12 direction and components can move a statement's figures | BLOCKER | amended (D4) | contract:102, contract:210 and contract:393; eval-plan:63; plan:132 (M12) |
| 14 | M13 a repaired missed line loses its link or reappears | BLOCKER | amended (D5) | contract:101 and contract:395; stories:341; scope:126; plan:142 (M13) |
| 15 | M14 L15 excludes Varies vendors, against R10 | BLOCKER | amended (D1) | contract:359; `wargames/ledger.md`:90; eval-plan:117; plan:152 (M14) |
| 16 | M15 two reads for the same card and period | BLOCKER | downgraded and amended (D8, operator sign-off) | contract:360 (unique index on card and period, loser fails as `duplicate_period`); plan:162 (M15). Verified by the tutor reading the function |
| 17 | M15 a stalled read overwrites a later one | BLOCKER | downgraded and amended (D8, operator sign-off) | contract:167 and contract:358 (attempt id and start time); plan:162 (M15) |
| 18 | M16 Just this once is forgotten at posting | BLOCKER | amended (D2) | contract:103, contract:545 and contract:574; plan:172 (M16, QA's test) |
| 19 | M16 a post during a delete | BLOCKER | downgraded and amended (D8, operator sign-off) | contract:576 and contract:593; plan:172 (M16) |
| 20 | M17 two editors log a broken history | BLOCKER | downgraded and amended (D8, operator sign-off) | contract:692 and contract:716; plan:182 (M17) |
| 21 | M18 non-consecutive months and CSV quoting | DEGRADED | amended (T2) | contract:764 and contract:789; plan:192 (M18) |
| 22 | M19 scorer denominators come from predictions | BLOCKER | amended (S4) | eval-plan:123 and eval-plan:130; plan:201 (M19) |
| 23 | M20 a half-finished reset leaves no demo user | DEGRADED | amended (T3) | contract:850; decisions:188; plan:211 (M20) |
| 24 | M21 the callback is redirected before it completes | DEGRADED | amended (S9) | contract:13; stories:32; frontend:57; plan:223 (M21) |
| 25 | M22 an uploaded or failed statement is stranded | BLOCKER | amended (S5) | stories:144; contract:311 and contract:382; plan:232 (M22) |
| 26 | M23 no authoritative default year | BLOCKER | amended (S6) | contract:636, contract:647 and contract:649; plan:242 (M23) |
| 27 | M24 identical test ids, and controls missing from the list | DEGRADED | amended (S10) | stories:36 (Control handles), stories:40, stories:60 and stories:64; plan:252 (M24) |
| 28 | M25 stage replies can't match the kit's exact lines | BLOCKER | amended (K1) | command:351; backend:121; plan:263 (M25) |
| 29 | M26 session checks are missing from QA's script | DEGRADED | amended (K6) | qa:155; plan:273 (M26) |
| 30 | M27 QA's identities | BLOCKER | amended (K7, L32 as amended) | qa:121 and qa:174; `wargames/ledger.md`:141; scope:211; plan:283 (M27) |
| 31 | M28 "three errors" can be one, and the generator is untested | BLOCKER | amended (S7, S13) | eval-plan:61; contract:741 and contract:851; plan:201 (M19) and plan:293 (M28) |
| 32 | M29 a story result can hide a manual check or a failing Must-have | BLOCKER | amended (S8, K2, K5) | stories:497; scope:208; qa:236; command:423; plan:303 (M29) |
| 33 | M30 the launch probe accepts any listener on port 3000 | DEGRADED | rebutted (X1) | The operator launches and tests by hand; a wrong page is obvious at once. Recorded at decisions:300 |
| 34 | §2 M03 a name mismatch is likelier than the signing mode | DEGRADED | amended (N2, P3) | contract:18 (one URL name); `.env.example`:8; command:199; plan:39 (M03) |
| 35 | §2 an incomplete scorer is likelier than a missing one | DEGRADED | rebutted (X2) | Accepted as a ranking, and the battle plan now ranks it that way (plan:201). The action it asks for is finding 22's, S4 |
| 36 | §2 QA setup starts at a landing page that no longer exists | DEGRADED | amended (K6, N5) | qa:144 and qa:155; frontend:168; plan:273 (M26) |
| 37 | §2 M30 a browser still signed in to the retired account | DEGRADED | deferred | Each recording take starts in a clean browser context. That belongs to the recording script (L29), written in a later session. The operator's by-hand step is at plan:313 (M30) |
| 38 | §3 the duplicate check needs the card and period before the rows | DEGRADED | amended (S11) | contract:797, contract:359 and contract:822; plan:162 (M15) |
| 39 | §3 a missed line doesn't always block through R29 | DEGRADED | amended (T4) | contract:172 and contract:572; stories:703; plan:142 (M13) |
| 40 | §3 R36 a card answer that arrives during a read | BLOCKER | amended (D8, kept as a BLOCKER, tested by QA) | contract:305 and contract:108; plan:162 (M15) and plan:172 (M16) |
| 41 | §3 C07 can't be regenerated on a clean machine | DEGRADED | rebutted (X3) | eval-plan:108 deliberately allows generating it once and saying so in `evals/README.md`. Recorded at decisions:300 |
| 42 | §3 QA fixes code after its tests and reports stale results | BLOCKER | amended (K3) | qa:198; plan:293 (M28) |
| 43 | §4 the "unknown baseline" fork can't be answered from the files | DEGRADED | rebutted (X4) | It can't arise on the first run, because no code folders exist. On a resume the kit asks the operator directly, and the battle plan now says to ask and write nothing (plan:19) |
| 44 | §4 connection and sign-in forks guess at causes | DEGRADED | amended (T5) | plan:39 (M03) and plan:273 (M26): forks branch on the stage that failed and leave L6 and L7's settings alone |
| 45 | §4 L26 adding tool names doesn't prove the browser can upload | BLOCKER | amended (K8) | qa:15 and qa:178; plan:273 (M26) |
| 46 | §4 the L20 repeat rule has no verdict for mixed results | BLOCKER | amended (D6) | eval-plan:147, eval-plan:149 and eval-plan:151; plan:201 (M19) |
| 47 | §5 A3 and A4 stop on our own tables and treat a fixable trigger as fatal | BLOCKER | amended (A1, S14) | plan:331 (AC3); contract:739 |
| 48 | §5 A5 loses the repair path and counts no runs | BLOCKER | amended (A2, D6) | plan:332 (AC4); eval-plan:151; command:83 |
| 49 | §5 A7 and A8 are stale, and `--rebuild` is destructive | DEGRADED | amended (A3) | plan:334 (AC6); command:35 |
| 50 | §5 A9 the demo password is printed, captured and stored | BLOCKER | amended (K4) | plan:335 (AC7); command:498 and command:535; backend:72; qa:113; contract:849 and contract:884 |
| 51 | §5 no abort for a "ready" declared without evidence | BLOCKER | amended (K5) | command:423 and command:451; qa:256; plan:303 (M29) |
| 52 | §6 the generator's inclusion rules are assumed, not written | DEGRADED | amended (D4) | eval-plan:63 (the table, the section boundaries and a worked total at eval-plan:84) |
| 53 | §6 runtime assumptions (timeouts, exit status, page volume) | MINOR | amended (T6) | eval-plan:143 and eval-plan:153; contract:852 |
| 54 | §6 C09's banner: none, or a green one | DEGRADED | amended (D7) | prd:227 and prd:324; contract:173; decisions:270 |
| 55 | §7 QA doesn't read the stories or the eval plan | BLOCKER | amended (K2) | qa:26 and qa:236; `wargames/ledger.md`:16; scope:81 |
| 56 | §7 one model writes the inputs, the code and the scorer | DEGRADED | rebutted (X5) | The control sits outside the model: the tutor reads the scorer and spot-checks answer-key rows against the PDFs after backend stage 1 (L33), S4 adds wrong-input tests (eval-plan:130), and the operator tests by hand. Recorded at decisions:300 |
| 57 | §7 no attempt history for the high-effort rule | DEGRADED | amended (K1) | command:137 (the staged record: stage, attempt, effort, failure) and command:351; scope:65; plan:263 (M25) |

Counts: 47 amended (one of them the MINOR finding), 4 downgraded and amended, 5 rebutted (all DEGRADED), 1 deferred. Total 57.
