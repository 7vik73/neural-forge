# Connect services

A Neural Forge login signs into this application. A Gmail account, Outlook account, Slack workspace connection, or Telegram bot authorizes an external service. These are separate identities.

Use **Connections** to add any number of supported service connections. A workflow step can also open the same connection dialog. Google and Microsoft use their own sign-in/consent screens; Neural Forge does not create new email addresses.

| Service | Authorization | Operations |
| --- | --- | --- |
| Gmail | Google OAuth | Incoming inbox email; search, read, draft, send, label |
| Outlook | Microsoft OAuth | Incoming inbox email; search, read, draft, send |
| Slack | Bot token | New channel message; read and send messages |
| Telegram | Bot token | Receive bot updates and send messages |
| Discord | Channel webhook | Send messages |
| Google Drive | Google OAuth | Supported file search/read/create/update |
| Google Calendar | Google OAuth | New events and supported event actions |
| Gemini | API key | Available-model discovery and AI text actions |
| Ollama | Local service | Downloaded local models and AI text actions |

Google OAuth permission is enabled per app: Gmail, Drive, and Calendar. The administrator configures developer OAuth credentials once in Installation settings. Each user then connects their own Google account. Microsoft similarly requires installation developer credentials and user consent. External providers may require account verification or additional permissions; errors are shown in the connection dialog.

Workspace settings let the owner choose a default connection for every service. Sending an email uses one Gmail or Outlook sender per action. Incoming Gmail triggers watch every Gmail inbox explicitly checked in that workflow; a new connection is not silently added.

Gmail’s default rule is new inbox email after activation. Optional sender/recipient/subject/body/label/attachment filters all match together. Advanced Gmail search is a separate mode. Each Gmail inbox has an independent baseline, checkpoint, and health state. Collected events wait durably if execution capacity is full.

Gmail samples are read-only examples, fetched from the selected inboxes using the same filter settings. Samples do not consume live events. Test simulates sends/writes but performs actual reads and AI calls. Real destination delivery must be verified with nominated test accounts after reconnecting.

AI models load automatically into a dropdown from the selected Gemini connection or local Ollama server. No silent provider/model replacement occurs. Workflow proposal generation is removed; AI text actions remain. Local operation search uses a separately bundled model and needs neither a Gemini API key nor Ollama.

Google Sheets and My Notes are retired.
