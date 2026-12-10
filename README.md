# Neural Forge

A guided automation app built with Next.js, NestJS, PostgreSQL, and Redis/BullMQ. Choose what starts a task, add actions, test, then turn it on.

## Run locally

Install Docker Desktop, then run `./start.sh` on macOS/Linux or `powershell -ExecutionPolicy Bypass -File .\start.ps1` on Windows. Open [localhost:4300](http://localhost:4300). Existing installations must take a verified backup before applying the redesign migration, which removes My Notes storage.

The launcher packages the website, API, background worker, database, and queue. Keep the computer awake and services running for automatic workflows. No cloud deployment is configured.

The first registered Neural Forge login becomes installation administrator. Each login receives a private workspace. Owners can share selected workspaces with editors/viewers; backend role checks and workspace fencing protect all operations.

## Build a workflow

1. Click **Create workflow**. Search triggers using everyday phrases such as “when I receive mail.” Triggers and actions are separate.
2. Select the service accounts and required options. Gmail triggers watch only explicitly selected Gmail inboxes. Optional filters narrow the emails; new inbox email is the default.
3. Fetch a matching sample, then add actions. Choose an earlier output once; technical paths and transformations stay under Advanced.
4. **Check setup** reports configuration issues. **Test** performs reads/AI calls but simulates sends/writes; it can consume provider quota. **Run now** performs real actions after confirmation.
5. **Turn on** enables automatic triggers. Gmail establishes a baseline before watching new emails, so historical mail is not replayed. **Apply changes** publishes edits while preserving unaffected live inbox checkpoints.
6. Inspect progress and results in the editor, or open Activity explicitly. Move workflows to Trash to stop future work; restored workflows stay off.

Supported services: Gmail, Outlook, Slack, Telegram, Discord, Google Drive, Google Calendar, Google Gemini, and local Ollama. Supported operations vary by service. Google Sheets, My Notes, built-in templates, and AI workflow generation are removed.

Workspace settings store searchable IANA timezone selection, default connections for every service, and default AI provider/model. New steps inherit defaults; changing defaults does not modify existing workflows. Incoming Gmail selections are independent of the default Gmail sender.

## Local search

Trigger/action discovery combines a pinned local MiniLM embedding model with names, synonyms, and typo matching. Search requires no Gemini API key. The model is downloaded and checked at build time; runtime remote downloads are disabled. Email intent filters keep “receive mail” out of Slack/Telegram results. Keyword fallback is labeled if local search assets cannot load.

## Development and checks

Use Node.js 24 and pnpm 10.34.7. Install dependencies with `pnpm install`, prepare the installation with `pnpm setup`, start PostgreSQL/Redis, migrate the appropriate database, and run `pnpm dev`. The search model is prepared automatically during development/production builds.

```sh
pnpm typecheck
pnpm test
pnpm build
node scripts/check-rework.mjs
node scripts/check-browser.mjs
```

The isolated check scripts create temporary databases and remove only their own fixtures. Real provider tests remain opt-in and require nominated test destinations. Mocked tests do not prove delivery through a user's live Gmail or Slack connection.

Start explaining the code with [the rework walkthrough](docs/rework-guide.md). Integration definitions, frontend features, and NestJS modules are separated by responsibility.

## Backups

Workspace settings support passphrase-encrypted backups and restoration into a new private workspace. Restored connections require testing; restored workflows stay disabled. Full installation backup/restore is available through `scripts/manage.mjs`.

The redesign snapshot script additionally verifies isolated database/file restoration before a fresh reset. `.env`, `.local`, backup archives, and recovery keys are private. Older backups with retired operations need the matching older application revision for recovery.

## Backend structure

This local working copy reorganizes the original backend by responsibility. Start with [the backend reading guide](docs/backend-guide.md), [the file index](docs/backend-file-map.md), and [verification results](docs/backend-verification.md).
