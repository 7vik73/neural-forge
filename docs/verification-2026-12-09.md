> Historical snapshot before the cloud-only cleanup. Current supported apps, architecture and test results are in [testing.md](testing.md), [app-integrations.md](app-integrations.md) and [ADR-005](adr/005-cloud-only-modules.md). Old Ollama/retired-connector instructions and archived business-workflow scripts do not apply to the current version.

# Current verification — 9 December 2026

Neural Forge source commit: `10a06298ae48d7e2f25f801105e6770deb38b922`. This report records new checks on the existing local installation, not a repetition of the October verification claims. Dates are presented for Asia/Kolkata.

## Verdict

The local app, manual workflows, local AI, webhooks, approvals, delays, cancellation and local note polling work in the exercised checks. Two current blockers are a failed Google authorization check and a reproducible scheduled-delivery defect. The project is not fully passing release acceptance.

| Check | Current result | Meaning |
| --- | --- | --- |
| Unit and provider-contract tests | 104 passed across 14 files | Application logic and controlled provider responses. |
| Database/API/engine/migration integration tests | 46 passed; 13 opt-in provider cases skipped | Real PostgreSQL tests, account boundaries and real local Ollama; the skipped cases require separately nominated provider fixtures. |
| Chromium browser journeys | 10 passed | Actual UI including signup/login, templates/canvas, previews, local AI run, notes, roles, isolation, app disconnection and workspace trash/restore. |
| Workspace and business-recipe typechecks | Passed | TypeScript checks succeeded. |
| Production build | Passed on retry, with a security warning | The first attempt stopped after compilation for a Next.js security advisory. The retry completed while retaining the warning. |
| Saved business examples | 25 fresh Previews passed; 9 blocked | All 34 were assessed. Blocked examples require a Google read; those reads were not executed after the readiness failure. |
| Preview write audit | 50 successful write/send steps simulated | Audited the effective graph scope for each completed step; no notes were persisted by these Preview runs. Simulated control steps are counted separately in the JSON evidence. |
| Extra live-worker smoke checks | 5 passed; 1 failed | Fresh synthetic fixtures through the running API and Docker worker. |

The automated suites total **160 passing tests**, with 13 additional opt-in cases skipped. The separate live-worker schedule failure remains a failure even though the existing automated suites passed.

## Real-worker checks

| Behavior | Result |
| --- | --- |
| Authenticated webhook rejects bad tokens and deduplicates delivery | PASS |
| Real worker persists an approval and continues only after approval | PASS |
| Real worker resumes a persisted delay | PASS |
| Cancellation during a delay prevents the later write | PASS |
| Unattended cron scheduling delivers a run through BullMQ | FAIL — Expected runtime state was not observed before the deadline. |
| Polling discovers a manual note and ignores automated note feedback | PASS |

The note-polling check waited for a baseline, created a manual note, observed the triggered run and waited another polling interval to check that automated note creation did not start a feedback loop. All temporary accounts, workflows and managed folders from the smoke checks were removed. Existing owner workflows were left disabled.

## Current provider readiness

| Saved provider | Authentication/readiness result | Scope of evidence |
| --- | --- | --- |
| Google account | FAIL | Authorization failed; Gmail, Sheets, Drive and Calendar need reconnection and retesting. |
| Gemini | PASS | Selected model is available; fresh business Previews also completed real Gemini AI steps. |
| Telegram | PASS | Bot identity check passed; message sends in business Previews were simulated. |
| Slack | PASS | Identity check and channel discovery passed; sends were simulated. |
| Discord | PASS | Saved webhook metadata is accessible; sends were simulated. |
| Microsoft / Outlook | PASS | Identity check passed; the Outlook follow-up Preview succeeded; drafts/sends were simulated. |

Local Ollama `qwen3:4b` passed real summarization and workflow-generation integration checks, and a real browser-started summary workflow saved a note through BullMQ. Database, Redis, Ollama and worker health were all true.

No saved accounts/connections were available for Notion, Excel 365, external MySQL/PostgreSQL, OpenAI, SMTP or IMAP. Their live operations remain unverified. There is no saved HTTP token connection; the public HTTP GET in the landing-page example succeeded without one. The installation PostgreSQL tests do not establish live compatibility with arbitrary external databases.

No external business messages were sent and no external business records were created or edited in these new checks. Connection tests can refresh credentials and update the local readiness status. The Google connection is now marked for reconnection.

## Defects and follow-up

### 1. Scheduled runs are repeatedly deferred

An enabled `* * * * *` workflow that should create a local note produced no run within the live test deadline. The queue retained a delayed first schedule job with iteration count 1, and no completed schedule jobs were observed during diagnosis.

In `apps/backend/src/runtime.ts`, `reconcile()` computes the next cron boundary and passes that future boundary as `startDate` to `upsertJobScheduler()`. The installed BullMQ repeat strategy starts its cron search at that date and chooses the following boundary. Reconciliation runs repeatedly and keeps moving the pending first job forward.

A calculation using the installed BullMQ and cron-parser code reproduced it:

| Refresh time (UTC) | Intended next occurrence | Occurrence selected with current options |
| --- | --- | --- |
| 2026-12-09T02:00:10.000Z | 2026-12-09T02:01:00.000Z | 2026-12-09T02:02:00.000Z |
| 2026-12-09T02:00:40.000Z | 2026-12-09T02:01:00.000Z | 2026-12-09T02:02:00.000Z |
| 2026-12-09T02:01:10.000Z | 2026-12-09T02:02:00.000Z | 2026-12-09T02:03:00.000Z |

Without the future `startDate`, the same installed repeat strategy selected the intended next occurrence. No application-code fix was applied during this testing pass. A fix must preserve the policy that missed occurrences after restart are skipped, then be verified with real repeated delivery and restart tests. Do not demonstrate unattended schedules as working yet.

### 2. Google authorization failed

Reconnect the existing Google account in Apps & connections, grant the intended Gmail/Sheets/Drive/Calendar access, run its connection test and rerun the nine blocked examples. The current generic connection error does not establish whether expiration, consent or another OAuth condition caused the failure.

### 3. Next.js security advisory

The installed Next.js 16.4.2 build emitted a known-vulnerability advisory. The build ultimately succeeded, but that does not resolve the advisory. Review and upgrade the dependency before public deployment; the exact advisory and patched target were not investigated in this testing pass. No dependency upgrade was applied.

## Business workflow matrix

A passing Preview proves the exercised processing path and simulated outputs. It does not prove external delivery, unattended trigger delivery or correctness for arbitrary real input. In particular, Preview of a Gmail send can pass while the Google account still needs reconnection.

| Workflow | Current assessment | Simulated writes/sends |
| --- | --- | --- |
| [Sales] Website leads → CRM and alerts | Preview passed | 4 |
| [Sales] Unanswered Gmail SLA escalation | Blocked — gmail.search, gmail.read | — |
| [Finance] Email → invoice draft and review | Preview passed | 3 |
| [Support] Gmail handbook answer draft | Preview passed | 1 |
| [Support] Telegram handbook answer bot | Preview passed | 1 |
| [Support] Slack handbook answer draft | Preview passed | 1 |
| [Management] Contract obligations → review checklist | Preview passed | 2 |
| [Personal] Telegram text → action checklist | Preview passed | 2 |
| [Management] Ask questions about the demo budget | Blocked — sheets.read | — |
| [Support] Drive handbook → grounded answer | Blocked — drive.read | — |
| [Email] Classify and label demo Gmail | Preview passed | 2 |
| [Marketing] Public landing-page improvement draft | Preview passed | 2 |
| [Personal] Calendar → Telegram brief with local AI | Blocked — calendar.list | — |
| [Learning] JSON basics → readable note | Preview passed | 1 |
| [Learning] Workflow basics in three steps | Preview passed | 1 |
| [Learning] No-code data mapping tutorial | Preview passed | 1 |
| [Operations] Low-stock alerts with boundary checks | Blocked — sheets.read | — |
| [Finance] Budget variance exception alerts | Blocked — sheets.read | — |
| [Finance] Unpaid invoice escalation and reminder draft | Blocked — sheets.read | — |
| [Management] Open-project deadline risk alerts | Blocked — sheets.read | — |
| [Management] Purchase request → approval and ledger | Preview passed | 3 |
| [Operations] Critical incident → parallel channel alerts | Preview passed | 4 |
| [Management] Meeting notes → brief and follow-up draft | Preview passed | 3 |
| [Management] Parallel KPI reads → weekly exception digest | Blocked — sheets.read | — |
| [Support] Feedback classification → exception alert | Preview passed | 2 |
| [Operations] CSV feedback → bounded AI classification | Preview passed | 3 |
| [Operations] New text file → AI summary and email draft | Preview passed | 2 |
| [Sales] Outlook mail → follow-up draft and Slack | Preview passed | 2 |
| [Email] Gmail self-delivery verification | Preview passed | 2 |
| [Email] Outlook self-delivery verification | Preview passed | 2 |
| [Sales] Durable delay → follow-up draft and alert | Preview passed | 2 |
| [Management] Reschedule a demo calendar review | Preview passed | 2 |
| [Management] Rewrite a note and preserve its source | Preview passed | 1 |
| [Management] Daily demo notes summary → Telegram | Preview passed | 1 |

## How to reproduce the main checks

Run from the repository root with Docker and the local app running:

```sh
pnpm typecheck
pnpm test
pnpm build
node node_modules/typescript/bin/tsc -p scripts/business-workflows/tsconfig.json --noEmit
node scripts/test-database.mjs
RUN_OLLAMA_TESTS=1 pnpm test:integration
RUN_OLLAMA_TESTS=1 pnpm test:e2e
```

The integration database must end in `_test`. Browser tests create temporary accounts in the running local installation and clean them up. The first unit run used `node node_modules/vitest/vitest.mjs run`; shared packages were then rebuilt as part of the production build. Integration and browser checks used the respective installed CLI entry points with local-model opt-in and JSON/HTML reporters.

Local evidence is in `.local/current-verification/`: `integration.json`, `browser.json`, `browser-report/index.html`, `connections.json`, `business-previews.json`, `runtime.json` and `scheduler-diagnosis.json`. The one-off verification scripts are alongside those records. These are ignored local artifacts, not bundled fixtures or committed credentials. The successful local-AI browser screenshot is `.local/studio-real-run.png`.

## Still outside this pass

- New real sends, external writes and all supported operations against every provider.
- Clean Windows/Linux/macOS installation and AMD64 runtime verification.
- Sleep/wake, daylight-saving transitions and a physical-machine restart during active work.
- Full-installation restore on another computer and the five-person beginner trial.
- Proof of each teammate's past contribution or their understanding of the code.

Use [the project walkthrough](project-walkthrough.md) for the first manual demo, the Run now code trace, the source map and an honest team-work explanation.
