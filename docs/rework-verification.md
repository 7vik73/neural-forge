# Redesign verification — 9 December 2026

The current implementation passes:

- 72 unit tests.
- 48 database-backed integration tests, using temporary databases.
- 9 browser tests against the working application on isolated test ports, including guided creation/execution, semantic email discovery, service disconnection, defaults/timezones, mobile layout, workflow Trash, trigger replacement, and viewer restrictions.
- Frontend/backend type checks, module dependency checks, and production/container builds.
- Local semantic search inside the backend container with networking disabled.
- Full encrypted pre-rework backup, verified through isolated database and managed-file restoration.

The Gmail regression checks prove that selected inboxes progress independently, unselected inboxes are ignored, source identity separates identical provider message IDs across Gmail accounts, receipts survive republishing and run-history deletion, and collected email bursts wait durably for available execution slots.

Recurring scheduling is exercised while reconciliation repeats, including stale-job behavior after restart. This supersedes the historical scheduling failure described in the earlier verification report.

Six live-provider tests remain deliberately skipped because no nominated credentials/destinations were supplied for this redesign. Mocked Gmail/Slack tests and successful previews do not prove delivery through a user's reconnected live accounts. Real Gmail arrival, AI summarization, and Slack delivery must be checked after connection setup.

No first-time-user study with five independent people was performed. The interactive prototype was reviewed in this chat, and automated browser tests cover the revised flow.

The fresh-start deployment uses a separate empty database, workspace-storage folder, and Redis/queue namespace. Previous database/files remain preserved. Private backup and deployment records are under `.local/recovery-backups`; recovery keys are separate under `.local/recovery-keys`. They are ignored by Git and must remain private.
