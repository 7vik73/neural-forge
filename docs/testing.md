# Verification and release gates

Current cloud-only verification: 9 December 2026. This supersedes the earlier reports that included Ollama, retired connectors and the scheduler failure.

## Automated checks

- Production build and workspace typecheck passed.
- 70 unit/contract tests passed using Vitest 4.1.12.
- 46 database/queue/account/migration integration tests passed. Six generic opt-in provider-fixture cases remain skipped by default; actual saved-account testing is recorded separately below.
- The scheduler regression uses actual Redis/BullMQ, repeatedly reconciles a recurring job and observes two deliveries. Restart handling rejects a stale occurrence. The old cron-deferral defect is fixed.
- Shared Redis authentication limits are checked across two limiter instances. Gemini daily-budget rejection and lease release are tested. Existing isolation, membership, cancellation, unknown-outcome and encrypted-backup cases remain.
- All 10 Chromium browser journeys are verified: eight passed in the first run; two stale test interactions were corrected and both passed in a targeted rerun. These cover signup/login, private/shared workspaces, role restrictions, connections, Gemini/timezone controls, notes, AI proposal editing, preview and a real background-worker run.
- The final pnpm dependency audit reports zero advisories. This is a point-in-time registry check, not a guarantee against future vulnerabilities.

```sh
pnpm typecheck
pnpm test
pnpm build
node scripts/test-database.mjs
pnpm test:integration
pnpm test:e2e
```

Tests use a dedicated PostgreSQL database with an `_test` suffix and Redis database 1 (or explicit TEST_REDIS_URL database 1–15). Browser suites seed randomly named fixture users/workspaces and remove their own data. Real provider fixtures are off by default and require separate explicit nominated write actions.

## Live saved-account checks

The user explicitly approved synthetic sends/writes to the existing demo resources. Six temporary workflows ran through the real background worker with preview=false. All six completed successfully:

| Workflow                     | Live operations                                                                                                      |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Gemini summary               | Actual Gemini generation, saved synthetic note                                                                       |
| Sheets and Telegram          | Read sample sheet header, append one labelled synthetic row, send one bot message                                    |
| Drive and Gmail              | Create labelled text file, send one test email to the nominated self address                                         |
| Calendar and Outlook         | Create labelled future event, send one Outlook test email to the nominated self address                              |
| Gmail and Slack              | Search test email, read the nominated Slack channel, send one labelled message                                       |
| Webhook/approval and Discord | Reject bad token, deduplicate same event, condition on severity, persist approval, send one labelled Discord message |

All six connection authentication tests passed. Readback confirmed the Sheets row, Drive contents, Calendar event, Slack message and Discord message. Both Gmail and Outlook messages were observed in the destination Gmail mailbox. Telegram returned the exact sent text and message ID; this proves provider acknowledgement, not that a person read it. Gemini processed only constant synthetic input; no real email or Slack content was sent to Gemini.

Verification tag: `NF-1796788651700`. Private machine-readable evidence: `.local/current-verification/cloud-workflows.json`. A fresh encrypted workspace backup before cleanup and another after the six completed runs were decrypted and checked. Passphrases are in separate private files. External labelled test artifacts remain as evidence. Only the six script-created workflows and their synthetic note were removed; the learning workspace ends with zero workflows, six saved connections and its original 25 notes.

Following that verification, the user requested a complete notes reset. All 25 notes in Personal were backed up, removed, and verified absent on 9 December 2026; all six connections remain. This later reset does not change the live-run results above.

## Limits on the claim

These checks verify the named operations, accounts and destinations at this time. They do not prove every API action, token-expiry path, provider outage, trigger type or cross-platform deployment. Polling/engine logic has automated coverage, but real incoming events were not generated for every provider during this live pass.

Public deployment remains deferred. Production OAuth approval, internet ingress/security review, full recovery on a second computer, clean-machine Windows/Linux tests, AMD64 image runtime verification and human beginner trials remain release work. The current project is suitable for demonstrating the verified scope; it is not established as an unlimited public production service.

## Architecture evidence

The requested Improve Codebase Architecture review used an independent read-only reviewer. See [ADR-005](adr/005-cloud-only-modules.md), the [interface map](interfaces.md) and [walkthrough](project-walkthrough.md). The code is grouped by identity, workflows, connections, AI, content, HTTP and infrastructure; the engine delegates connection policy rather than owning provider credentials.
