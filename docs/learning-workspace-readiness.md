> Historical snapshot before the cloud-only cleanup. Current supported apps, architecture and test results are in [testing.md](testing.md), [app-integrations.md](app-integrations.md) and [ADR-005](adr/005-cloud-only-modules.md). Old Ollama/retired-connector instructions and archived business-workflow scripts do not apply to the current version.

# Readiness for building workflows by hand

Checked on 9 December 2026, after the initial project audit. This record supersedes the initial Google authorization and old Gemini-model readiness findings. Historical workflow test results remain in `verification-2026-12-09.md`.

## Workspace reset

The user requested removal of all existing saved workflows before rebuilding six increasingly difficult examples themselves. All **35 saved workflows** were disabled and had no active runs. A supported encrypted workspace backup was created, read back and successfully decrypted, and its workflow IDs were checked before deletion.

The workspace now contains **zero saved workflows**. Its six saved connections, 25 notes and managed files were preserved. The built-in template gallery is still available. No replacement workflows have been created.

Local recovery files:

- Archive: `.local/workflow-reset-2026-12-09T02-43-57-909Z/workspace-backup.json`.
- Recovery instructions and reset receipt: the same folder's `RESTORE.txt` and `reset-report.json`.
- Passphrase file: `.local/backup-keys/workflow-reset-2026-12-09T02-43-57-909Z.txt`, stored separately with private file permissions. Keep it private.

The backup can be restored through the app into a new private workspace with remapped references and disabled workflows. It preserves the pre-reset workspace; restoration does not overwrite the empty learning workspace.

## Current live checks

| Service | Evidence | Result |
| --- | --- | --- |
| Gmail | Profile email and label discovery through the renewed Google connection | Passed |
| Google Sheets | Existing synthetic Leads header read and spreadsheet tab discovery | Passed |
| Google Drive | Existing synthetic handbook read through the app's Drive action | Passed |
| Google Calendar | Calendar selector and existing synthetic event read | Passed |
| Google authorization | All four configured app scopes verified | Passed |
| Telegram | Bot identity and access to the existing demo chat | Passed |
| Slack | Authentication, channel discovery, demo-channel membership and actual workflow message reading | Passed |
| Discord | Webhook metadata and the expected demo destination | Passed |
| Microsoft Outlook | Authentication and Inbox folder access | Passed |
| Ollama | Actual synthetic summarization with local `qwen3:4b` | Passed |
| Gemini | Model access and actual synthetic summarization | Passed |
| Infrastructure | PostgreSQL, Redis, Ollama and worker health; empty workflow list | Passed |

Google reconnection was completed by the user. A live profile lookup confirmed that Gmail, Sheets, Drive and Calendar share the same saved Google Workspace account. Its address is recorded only in the private local verification artifact. Gemini uses its own API key and does not inherit that Workspace login.

The saved Gemini default was `gemini-2.5-flash`, which returned HTTP 404 during a generation request. It was changed to the app's current default, `gemini-3.5-flash-lite`, after that model passed live generation. The API key was unchanged, and a fresh generation using the updated saved model passed.

An extra Slack channel-info probe initially used a request format rejected by that endpoint. Its GET-form probe passed; the actual product `conversations.history` call also passed. No Slack application-code change was required.

## What these checks establish

All six saved provider connections passed their relevant authentication/readiness checks. Selected real reads and both actual AI generation paths also passed. No messages were sent, no external business records were written, and no replacement workflows were created. Send permissions and downstream delivery will be tested with nominated destinations as part of the guided builds.

Notion, Excel 365, external MySQL/PostgreSQL, OpenAI, SMTP and IMAP have no saved accounts here. They are optional additions, not prerequisites for building six varied examples with the existing services. Public HTTP reads can work without a saved HTTP token; authenticated destinations need their own connection.

The scheduler defect identified in the initial audit remains unresolved. The learning sequence should use manual starts, tested webhooks or carefully verified polling until scheduled delivery is fixed and retested. The earlier Next.js security advisory also remains unresolved.

## Next learning step

Choose six examples that gradually add input mapping, local transformations, AI, app reads, conditions, approvals and multiple outputs. Build one at a time with the user's hands on the editor. Before each run, have the user predict its output; afterward inspect the real step inputs, outputs and saved result. Introduce an additional connection only when the selected example needs it. Do not generate all six workflows automatically.

Local evidence: `.local/current-verification/learning-connections.json`, `google-connections.json`, `gemini-model-update.json` and `empty-learning-workspace.jpg`. The verification scripts are alongside those ignored local artifacts and contain no bundled provider credentials.
