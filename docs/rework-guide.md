# Explain the rebuilt application

Neural Forge is a modular monolith: the website and background worker use one NestJS backend codebase, one PostgreSQL database, and one Redis queue. A module is a responsibility boundary, not another deployed service.

## Follow one email through the code

1. The user connects a Gmail account. The Connections module authorizes it and encrypts its credentials. A Neural Forge login is separate from a Gmail account.
2. The editor saves a draft containing an incoming-email trigger, selected Gmail connection IDs, an AI action, and a Slack action. Input references connect specific earlier outputs to later fields.
3. Check setup validates the graph, service permissions, and the selected AI model. It does not prove destination delivery.
4. Get sample fetches matching existing emails without updating checkpoints or starting a run. Test uses the chosen input, performs reads and AI calls, and simulates external writes.
5. Turn on publishes an immutable version. The API saves it; the worker establishes an independent baseline for every selected Gmail inbox.
6. The worker polls about every 30 seconds. Each inbox advances independently; an inaccessible inbox cannot block the healthy ones.
7. A new matching Gmail message is recorded in TriggerEvent inside the same transaction that advances the inbox checkpoint. The identity includes workflow, source Gmail connection, and message ID. Republishing or deleting run history cannot repeat that event.
8. A separate admission transaction starts collected events as execution slots become available, clearing their staged payload after admission. The execution engine resolves the email-body reference and queues the AI step. The selected provider and model summarize the body.
9. The Slack action receives the summary and posts it to the selected channel. It records the result; uncertain external writes require inspection before retry.
10. The editor polls run details and displays inputs, outputs, status, and failures on the same page.

## Module map

| Module | Responsibility | Starting file |
| --- | --- | --- |
| Identity | Neural Forge logins, sessions, workspace membership, roles | `apps/backend/src/identity/identity.module.ts` |
| Connections | OAuth, encrypted service credentials, resources, disconnection | `apps/backend/src/connections/connections.module.ts` |
| Catalog | Search existing triggers/actions using local embeddings and keywords | `apps/backend/src/catalog/catalog.module.ts` |
| Workflows / execution | Drafts, validation, publishing, runs, polling, scheduling, Trash | `apps/backend/src/workflows/execution.module.ts` |
| AI | Model discovery and AI text actions | `apps/backend/src/ai/ai.module.ts` |
| Operations | Health, files, backups, recovery | `apps/backend/src/http/operations.module.ts` |
| Infrastructure | Database access, scope fencing, request limits | `apps/backend/src/infrastructure/infrastructure.module.ts` |

The two module-level circular references reflect real lifecycle dependencies: workspace/connection removal must cancel workflow execution, while execution uses workspace maintenance and service connections. Service injection remains acyclic. Avoid adding business logic to the root module.

Frontend features live under `apps/web/src/features/workflows`: the operation picker, Gmail setup, field controls, canvas, and inline results are separate components. The builder coordinates saving and selection; it does not execute external service calls itself. Shared timezone selection lives under `components`.

Each integration’s operation metadata lives under `packages/connectors/src/integrations`. The catalog assembles it; the shared contracts describe fields, bindings, settings, and graph structure. Graph validation and input resolution live in `packages/workflow`.

## Important distinctions to explain

- **Neural Forge login:** controls access to this application.
- **Gmail/Outlook account, Slack connection:** authorizes access to an external service.
- **Trigger:** starts a run. **Action:** executes after a trigger.
- **Draft:** editable configuration. **Published version:** immutable configuration used by automatic runs.
- **Sample:** read-only example. **Test:** writes simulated, reads/AI real. **Run now:** real actions.
- **Docker:** packages the website, API, worker, database, and queue. It is not the backend framework.
- **NestJS:** the backend framework. PostgreSQL stores durable state; Redis/BullMQ dispatches background work.
- **Local semantic search:** a pinned MiniLM model runs on the host CPU, independently of Gemini/Ollama credentials. Downloads happen at build/setup time; runtime remote downloads are disabled. A visible keyword fallback is available if local assets are missing.

## Verification and recovery

`node scripts/check-rework.mjs` owns a temporary `_test` database. `node scripts/check-browser.mjs` also starts the working app on ports 4400/4401 with a separate database, queue, and file root. Neither migrates the live installation.

`node scripts/rework-snapshot.mjs` creates an encrypted full backup, reads it back, restores its database and files in isolation, and checks the results. Recovery keys are stored separately under `.local/recovery-keys`, never printed. Backups live under `.local/recovery-backups`, outside managed workspace storage.

Notes, Sheets, built-in templates, and AI workflow proposals are retired. Older archives containing those operations must be recovered with their matching older application revision. Historical migrations remain as the upgrade history; they are not active features.
