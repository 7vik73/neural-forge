# Backend guide after restructuring

This working copy starts from original commit `d9af1928c45e83b5500189dabdb6b2de1b4e2e5c`. It does not use the earlier Reworked Neural Forge implementation.

The original folder remains the fallback. Changes here organize the backend; frontend source, shared packages, schema/migrations and provider operation definitions are unchanged.

## Remember the flow

**Request → controller → service → database/outbox → queue → worker → step/action → saved result.**

A controller receives HTTP requests. A service owns application rules. A provider client talks to an external API. The engine coordinates execution; it delegates the detailed work. A published workflow is a fixed configuration, while a run is one execution of that configuration.

## Backend areas

| Folder under `apps/backend/src` | Responsibility |
|---|---|
| `identity` | Thin HTTP controllers; authentication, passwords, profile, sessions, account status and guards |
| `workspaces` | Workspace creation, membership, invitations, settings, Notes and lifecycle |
| `workflows` | Drafts, validation, publishing, status, import/export and trash |
| `execution` | Creating runs, advancing steps, input resolution, controls, state and recovery |
| `triggers` | Reading incoming events, checkpoints, sample input and event admission |
| `jobs` | Worker lifecycle, job routing, outbox publishing and recurring/one-time schedules |
| `connections` | Credential storage, OAuth, connection checks, mailbox browsing and disconnection |
| `providers` | External service clients, action handlers and email normalization/batching |
| `operations` | Dispatching actions, built-in data/logic/file operations and write simulation |
| `ai` | Provider/model selection, request execution, separate Redis/quota limits, action prompts and adapters |
| `catalog` | Operation listings, search and connected-app status |
| `files` | Managed file access and verified legacy-file migration |
| `backups` | Archive format/encryption, export, identity remapping and restore |
| `system` | Health, installation OAuth/settings and periodic retention |
| `infrastructure` | Prisma access, mandatory workspace fencing, encryption, rate limits and HTTP errors |

`main.ts` starts the HTTP API; `worker.ts` starts background execution. Nest module files wire the collaborators together. Several original paths are one-line compatibility exports so existing tests and consumers can continue importing them; study their destination, not the forwarding file. Internal implementation imports now point directly to their owners.

## Read these first

1. `workflows/workflows.controller.ts`: find the save, enable and run routes.
2. `workflows/workflow-drafts.service.ts`: creation and revision-checked saving.
3. `workflows/workflow-validation.ts` and `workflow-publishing.ts`: checks and published versions.
4. `execution/engine.ts`: a short map of the execution collaborators.
5. `execution/run-creation.ts`: run admission, snapshot scope and initial dispatch.
6. `jobs/outbox-publisher.ts`, `job-handler.ts` and `runtime.ts`: how a saved dispatch reaches a worker.
7. `execution/run-progress.ts`: which steps are ready, skipped, complete or failed.
8. `execution/step-executor.ts` and `step-state.ts`: resolve inputs, claim an attempt, execute and save the result.
9. `operations/operations.ts` and one `providers/actions` handler: what an action actually does.
10. `execution/execution-recovery.ts`: restart recovery, delayed work and uncertain write outcomes.

You do not need to memorize every file. For any important method, explain its input, main decision, output/persisted state and failure path.

## One example: new Gmail email → AI summary → Slack

1. The workflow controller saves a draft through `WorkflowDrafts`.
2. `WorkflowValidation` checks it; `WorkflowPublishing` publishes a version and preserves applicable inbox progress.
3. `triggers/polling.ts` delegates Gmail collection to `gmail-poller.ts` and `readers/gmail.ts`.
4. The reader returns new events plus a checkpoint. Collection persists events and checkpoint changes atomically. `email-admission.ts` starts staged events only when execution slots exist.
5. `RunCreation` records a run and an outbox dispatch in the same transaction.
6. The outbox publisher adds the job to BullMQ. The job handler restores the workspace from stored ownership, then calls the engine.
7. `RunProgress` selects a ready step. `StepExecutor` resolves the email-body input and calls `Operations`.
8. The AI action goes through `ai-actions.ts` and `ai-request-runner.ts` to the selected provider. Its result becomes an earlier-step output.
9. `providers/actions/slack.ts` passes the summary through `slack-client.ts` to Slack.
10. Step state and run results are saved. The existing frontend reads run status/results through the same API URLs.

External writes remain simulated in Test; reads and AI calls can be real. Run now performs real actions. This refactor was verified with synthetic fixtures, not by sending your live emails/messages.

## Where the large files went

| Original | Current implementation files |
|---|---|
| `identity/accounts.ts` | Thin account/auth/admin controllers; authentication, passwords, profile, sessions, account credentials/status; workspace members/invites/settings/Notes controllers |
| `identity/scope.ts` | `identity/access-context.ts`, `workspaces/workspace-access.ts`, `infrastructure/scoped-client.ts` |
| `identity/workspaces.ts` | Workspace core, lifecycle, maintenance and small Workspaces facade |
| `workflows/engine.ts` | Execution facade, run creation/progression, step execution/state, controls, run actions, recovery, policy/locks/retention; workflow validation/publishing; scheduled-run handler |
| `workflows/polling.ts` | Trigger coordinator, provider readers, Gmail/Outlook pollers, shared Telegram inbox and email admission |
| `workflows/runtime.ts` | Job runtime, routing, outbox publisher, schedule registry and retention service |
| `workflows/operations.ts` | Operations dispatcher, built-in operations, preview, Gmail/Telegram action handlers and email helpers |
| `connections/connections.ts` | Credential store, node checks, Google/Microsoft OAuth, Microsoft/Telegram clients, probes/discovery and short Connections facade |
| `connections/apps-executor.ts` | Thin action dispatcher; Drive, Calendar, Slack, Discord and Outlook handlers |
| `connections/email-mailbox.ts` | Shared browser/count/selection logic, provider mailbox readers and cursor/path helpers |
| `infrastructure/backups.ts` | Backup controllers/facade, export, restore, encryption, format, identity mapping, graph rewriting and record restoration |
| `infrastructure/storage.ts` | Workspace defaults, managed file access and legacy migration |
| Catalog/system/run/sample controllers | Routes and detailed implementations moved to their owning areas |

## Things that deliberately stay together

- The 34-line provider transport remains centralized: it classifies failures and uncertain write outcomes.
- Small email filtering, HTML-to-text and batch helpers remain coherent units.
- Local search remains one small service.
- Delay, approval and foreach handlers are separate under `execution/controls/`. The control coordinator still shares attempt/event/outbox updates and passes its existing transaction to each handler.
- Closely related database changes remain in the same transaction. Splitting files did not split transactions or change database schema.

## Team ownership

Keep your three-person division: frontend, backend, and database/shared data structures. The folders above organize study for the backend owner; they do not require assigning a different person to every feature. Everyone should know the shared end-to-end flow.

See [the complete backend file index](backend-file-map.md) and [verification results](backend-verification.md).

## Completed finer separations

- `identity/authentication.service.ts` owns registration, login lookup, session authentication and logout persistence.
- `identity/passwords.service.ts` owns recovery and password-change transactions.
- `identity/profile.service.ts` owns profile changes and account-removal requests.
- `ai/ai-limits.ts` owns the Redis lease, cancellation while waiting, daily quota checks and lease release. The request runner owns adapter calls and usage recording.
- `execution/controls/delay.ts`, `approval.ts` and `foreach.ts` own each control step. `execution/controls.ts` coordinates the shared transaction and state/event updates.
