# Application interfaces

All workspace paths below are under `/api/v1/workspaces/:workspaceId`. Session authentication, origin checks for mutations, and workspace role enforcement apply on the backend. Viewers may read; editors may build/run; owners manage defaults, membership, backups, and permanent workflow deletion.

| Interface | Behavior |
| --- | --- |
| `GET catalog` | Supported trigger/action metadata; no credentials |
| `GET catalog/search?q=&kind=trigger\|action&app=` | Local semantic search with lexical fallback; returns `mode` and `items` |
| `GET/POST workflows` | Active workflow list / create draft |
| `GET workflows?trash=true` | Trashed workflow list |
| `GET/PATCH workflows/:id` | Inspect / revision-checked draft save |
| `POST workflows/:id/validate` | Field-linked configuration issues |
| `POST workflows/:id/sample` | Read-only matching Gmail samples; does not update trigger checkpoints |
| `POST workflows/:id/enable` | Validate and publish immutable version |
| `POST workflows/:id/disable` | Stop future automatic trigger admission |
| `POST workflows/:id/inboxes/:connectionId/reset` | Explicit `{skipPending:true}` recovery; establishes a fresh baseline |
| `POST workflows/:id/trash` | Disable, cancel pending runs, retain recoverable history |
| `POST workflows/:id/restore` | Restore switched off |
| `DELETE workflows/:id` | Owner-only permanent deletion after trash and lease settlement |
| `POST workflows/:id/runs` | Preview/test or real manual execution; returns run identity |
| `GET runs/:id` | Status and step input/output/error records |
| `GET runs/:id/events` | Server-sent execution events |
| `POST runs/:id/cancel\|approval\|retry` | Existing execution controls; uncertain delivery requires destination inspection |
| `GET/POST connections` | List non-secret metadata / save encrypted credentials |
| `POST connections/:id/authorize\|test\|disconnect` | Service authorization and lifecycle |
| `GET connections/:id/resources` | Available channels, folders, calendars, and supported resources |
| `GET/PATCH settings` | Workspace timezone, retention, service defaults, optional AI defaults |
| `GET ai/models` | Models actually available to the selected provider connection |

The shared graph contract remains `schemaVersion:1`. A Gmail trigger stores selected IDs in `config.connectionIds`; its output includes the source connection and receiving email address. Single-sender actions keep `config.connectionId`. Service defaults resolve into saved configuration, not into a changing live reference.

`Workflow.deletedAt` implements Trash. `TriggerEvent` is the durable email ingestion ledger: it stores an event payload until an execution slot is available, then retains the unique receipt after admission. Run-history retention does not remove that receipt.

Installation health is available at `/api/v1/system/health`; bootstrap indicates whether the first Neural Forge login exists. The root NestJS module composes feature modules; it does not contain business logic.

Retired Notes, Sheets, template, and workflow-generation interfaces are absent. See the rework walkthrough for code ownership and recovery of older archives.
