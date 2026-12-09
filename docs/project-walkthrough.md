> This walkthrough describes the pre-redesign application. For the current code and email-to-Slack path, start with [the modular rework guide](rework-guide.md).

# Explain Neural Forge and build six workflows

Neural Forge turns a visual graph into durable background jobs. Next.js displays the editor; NestJS validates and saves definitions; PostgreSQL keeps users, workspace data and run state; Redis/BullMQ dispatches work; provider APIs perform the selected actions. Gemini is a remote API accessed through an encrypted workspace connection, while Ollama runs a downloaded model on the local machine.

## Read the code in this order

1. `packages/contracts/src/index.ts`: identify a WorkflowDefinition, node config, input binding, edge, AI settings and OperationError.
2. `packages/connectors/src/catalog.ts`: find one step’s fields/outputs/effect/retrySafe. `apps.ts` groups steps into the nine app cards.
3. `apps/web/src/workflow-builder.tsx` and `workflow-create.tsx`: follow how a selected step becomes a saved graph. `ai-controls.tsx` owns AI provider/model selection; `views/connections-view.tsx` owns account UI.
4. `apps/backend/src/workflows/workflows.controller.ts`: follow create, validate, publish and run. Drafts and published versions differ.
5. `apps/backend/src/workflows/engine.ts`: follow createRun → advance → execute → completion. Find the transaction outbox and attempt lease; explain why duplicate queue delivery need not repeat a completed step.
6. `apps/backend/src/workflows/operations.ts`: trace data.text, notes.create, Gmail and Sheets. Trace Drive/Calendar/Slack/Discord/Outlook through `connections/apps-executor.ts`.
7. `apps/backend/src/ai/ai.ts` and `ai-providers.ts`: trace provider selection, Gemini credentials or local Ollama access, quota admission, request and output validation.
8. `identity/auth.ts`, `identity/scope.ts` and `infrastructure/database.ts`: explain session/role checks and the mandatory workspace boundary.
9. `workflows/runtime.ts`, `polling.ts`, `infrastructure/backups.ts`: explain unattended execution, source cursors, restarts and recovery.

Do not try to memorize every line. For each file, explain its input, output, persisted state, caller and failure path. Use the [interface map](interfaces.md) when a call crosses modules.

## Six manual practice workflows, in increasing difficulty

Build these yourself, one at a time. Temporary verification workflows are separate and are removed after evidence is saved. Each practice workflow should be Previewed, Run once, explained from its execution history, then left disabled until reviewed.

| #   | Workflow                                                                                                                | What to explain                                                                                   | Apps covered               |
| --- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | -------------------------- |
| 1   | Manual → Format text → Create note                                                                                      | Constant input, output reference, graph edge, preview versus write                                | Built-in notes/data        |
| 2   | Manual → AI summary → Telegram message                                                                                  | Provider/model selection, inherited AI settings, destination chat                                | Gemini or Ollama, Telegram |
| 3   | Manual → Read Sheets → Filter/map sample rows → Append one sample row                                                   | Array/object mapping, explicit column order, range and duplicate-write risk                       | Google Sheets              |
| 4   | Manual → Create Drive text file → Read its result → Send Gmail                                                          | Binding a generated ID, cloud readback, OAuth versus Gemini key                                   | Drive, Gmail               |
| 5   | Schedule → List Calendar → Format a digest → Read Slack → Ask approval → Send Slack                                   | Schedule timezone, baseline/read result, durable approval and channel scopes                      | Calendar, Slack            |
| 6   | Authenticated webhook → Condition → Create Calendar event → Approval → parallel Outlook and Discord sends → Join → Note | Webhook secret/idempotency, true/false ports, parallel dependencies, unknown outcome and recovery | Outlook, Discord, Calendar |

Together these cover every retained cloud app. Use the intended destinations and review inputs before enabling a workflow. There are six provider connections for nine cards because Google shares one OAuth account. Outlook uses Microsoft OAuth; Discord uses a channel webhook, Telegram a bot token and Slack a bot token. Ollama is selected in workflow AI settings and does not require a connection.

For workflow 1, start with text `  hello team  `, choose upper formatting and bind the note’s text to Format text → text. Predict the note before pressing Run. Inspect each step’s input/output afterwards. We will guide the remaining workflows interactively instead of creating them all for you.

## Presenting the project as a team of three

Describe actual contributions and supporting evidence. Git commit authorship alone is incomplete, especially when code was committed from one computer. A contribution table can separate implementation, integration configuration, test execution, UI design, documentation and presentation work.

If you wrote most code, say that clearly: “I led implementation and integration. We worked together on requirements, testing and explanation,” only if that is accurate. Ask each teammate to demonstrate the pieces they actually worked on and can explain. Do not invent equal coding shares. Keep an honest note of AI assistance according to your course’s requirements.

## Completion claim

The current app can be demonstrated as a scoped workflow-studio project once its named demo checks pass. A percentage needs an agreed rubric; source size or passing tests cannot establish an honest percent complete. Public deployment, broad production OAuth verification, cross-platform trials and external-provider edge cases remain separate work. Current verification is in [testing.md](testing.md).
