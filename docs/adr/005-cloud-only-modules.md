# ADR-005: Cloud apps and explicit backend modules

Status: accepted, 9 December 2026. Supersedes the provider choices and computer-only product scope in ADR-004; the account/workspace security model remains.

The user selected nine cloud apps: Gmail, Sheets, Drive, Calendar, Gemini, Telegram, Slack, Discord and Outlook. OpenAI, SMTP, IMAP, generic HTTP, Notion, Excel and external SQL connectors are removed from the catalog, validation, executors, UI and dependencies. Local Ollama is supported as an AI provider alongside Gemini. Internal PostgreSQL and Redis remain essential infrastructure.

Backend code is grouped into identity, workflows, connections, ai, content, http and infrastructure. Connections owns account resolution, app grants and credential decryption. Operations owns executable node behavior and delegates provider calls. ExecutionEngine owns durable run state and graph advancement. Runtime owns queue dispatch/recovery and recurring scheduling. Controllers are split by API responsibility. This keeps state/security boundaries explicit without adding a service framework or duplicating contracts.

WorkflowAI supports Gemini and local Ollama. Gemini requires an explicit workspace connection; Ollama uses the configured local endpoint and downloaded model. The daily request budget is checked after the shared AI lease is acquired; failed budget admission releases the lease. There is no implicit provider fallback. Signup/login protection uses shared Redis limits. Active runs and workspace creation use database transaction locks and bounded admission.

Recurring BullMQ scheduling receives the cron pattern and timezone without an exclusive future startDate. Previously the next cron boundary was reused as startDate; repeated reconciliation advanced delivery. Regression tests exercise actual repeated jobs while reconciling, and stale occurrences after restart remain skipped.

Public hosting remains deferred. Configuration has HTTPS/hosted-mode guards, but an internet deployment still needs trusted ingress, persistent storage, OAuth readiness, operating procedures and a new security review. Removing the word local does not make the running installation public.
