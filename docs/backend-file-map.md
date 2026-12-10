# Complete backend file index

Paths are relative to `apps/backend/src`. Configuration and tests are omitted. Export-only files preserve compatibility; follow their exports to the implementation. Method lists help locate code and are not a memorization checklist.

| File | Lines | Contains |
|---|---:|---|
| `ai/ai-actions.ts` | 61 | AIActions: process |
| `ai/ai-choice.ts` | 16 | resolveAIChoice |
| `ai/ai-limits.ts` | 43 | AILimits: acquire, checkDailyQuota, release, onModuleDestroy |
| `ai/ai-models.ts` | 53 | AIModels: credentials, models, validateChoice |
| `ai/ai-providers.ts` | 10 | Shared definitions / exports |
| `ai/ai-request-runner.ts` | 75 | AIRequestRunner: onModuleDestroy, chat |
| `ai/ai.controller.ts` | 30 | AIController: models, test |
| `ai/ai.module.ts` | 6 | AIModule |
| `ai/ai.ts` | 40 | WorkflowAI: credentials, models, validateChoice, settings, chat, process, onModuleDestroy |
| `ai/providers/gemini.ts` | 57 | Shared definitions / exports |
| `ai/providers/ollama.ts` | 65 | ollamaAnswer |
| `ai/providers/request.ts` | 45 | request |
| `ai/providers/types.ts` | 13 | type AIRequest; type AIResult; type AIAdapter |
| `app.module.ts` | 20 | AppModule |
| `backups/backup-format.ts` | 31 | type RestorePayload |
| `backups/backups.controller.ts` | 21 | BackupsController: backup; WorkspaceRestoreController: restore |
| `backups/backups.service.ts` | 20 | WorkspaceBackups: backup, restore |
| `backups/encryption.ts` | 40 | sealWorkspaceBackup; openBackup |
| `backups/export.service.ts` | 58 | WorkspaceExport: backup |
| `backups/graph-rewrite.ts` | 22 | rewriteGraph |
| `backups/identity-mapping.ts` | 23 | restoreIdentities; type RestoreIdentities |
| `backups/restore-records.ts` | 139 | restoreRecords |
| `backups/restore.service.ts` | 97 | WorkspaceRestore: restore |
| `catalog/apps.controller.ts` | 26 | AppsController: apps |
| `catalog/catalog.controller.ts` | 19 | CatalogController: catalog, find |
| `catalog/catalog.module.ts` | 13 | CatalogModule |
| `catalog/public-catalog.controller.ts` | 10 | PublicCatalogController: catalog |
| `catalog/search.ts` | 64 | CatalogSearch: load, find |
| `connections/app-resources.ts` | 19 | AppResources: resources |
| `connections/apps-executor.ts` | 39 | AppExecutors: slack, resources, execute |
| `connections/connection-impact.ts` | 53 | pauseConnectionUsage |
| `connections/connection-lifecycle.ts` | 102 | ConnectionLifecycle: disconnect, reconnectApp |
| `connections/connection-policy.ts` | 71 | configuredApps; disabledApps; activeApps; assertAppEnabled; nodeApp; usesConnection |
| `connections/connection-tests.ts` | 77 | ConnectionTests: test |
| `connections/connections.controller.ts` | 69 | ConnectionsController: list, save, test, authorize, disconnect, connectApp, resources, remove |
| `connections/connections.module.ts` | 14 | ConnectionsModule |
| `connections/connections.ts` | 96 | Connections: list, save, get, assertNode, assertApp, storedCredentials, oauth, authorize, callback, google, microsoftTenant, microsoftAuthorize, microsoftScopes, microsoftToken, microsoftCallback, microsoft, telegram, telegramSnapshot, test, resources |
| `connections/credential-store.ts` | 110 | CredentialStore: list, save, get, storedCredentials |
| `connections/email-browser.controller.ts` | 32 | EmailBrowserController: emails |
| `connections/email-cursor.ts` | 25 | readEmailCursor |
| `connections/email-mailbox.ts` | 88 | type EmailProvider; EmailMailbox: page, browse |
| `connections/google-oauth.ts` | 129 | GoogleOAuth: oauth, authorize, callback, google |
| `connections/microsoft-oauth.ts` | 112 | MicrosoftOAuth: microsoftTenant, microsoftAuthorize, microsoftScopes, microsoftToken, microsoftCallback |
| `connections/node-connection-checks.ts` | 44 | NodeConnectionChecks: assertNode, assertApp |
| `connections/oauth-callback.controller.ts` | 30 | OAuthCallbackController: microsoftCallback, callback |
| `connections/resource-discovery.ts` | 56 | ResourceDiscovery: resources |
| `connections/transport.ts` | 34 | providerFetch |
| `content/content.controller.ts` | 1 | Compatibility exports → implementation files |
| `execution/ai-retention.ts` | 21 | AIRetention: purgeAIDetails |
| `execution/controls.ts` | 51 | ControlSteps: control |
| `execution/controls/approval.ts` | 13 | ApprovalControl: execute |
| `execution/controls/delay.ts` | 18 | DelayControl: execute |
| `execution/controls/foreach.ts` | 46 | ForeachControl: execute |
| `execution/controls/types.ts` | 6 | type ControlResult; type ControlHandler |
| `execution/engine.ts` | 70 | ExecutionEngine: validate, publish, createRun, scheduledRun, advance, execute, approve, cancel, retry, recover |
| `execution/execution-locks.ts` | 4 | lockRun |
| `execution/execution-policy.ts` | 7 | Shared definitions / exports |
| `execution/execution-recovery.ts` | 112 | ExecutionRecovery: recover |
| `execution/run-actions.ts` | 95 | RunActions: approve, cancel, retry |
| `execution/run-creation.ts` | 59 | RunCreation: createRun |
| `execution/run-events.ts` | 44 | RunEvents: events |
| `execution/run-progress.ts` | 143 | RunProgress: advance |
| `execution/run-queries.ts` | 33 | RunQueries: list, get |
| `execution/runs.controller.ts` | 62 | RunsController: list, get, events, cancel, approval, retry |
| `execution/step-executor.ts` | 172 | StepExecutor: execute |
| `execution/step-state.ts` | 49 | StepState: complete |
| `execution/types.ts` | 9 | type ControlWork |
| `files/files.controller.ts` | 20 | ContentController: files, read |
| `files/legacy-file-migration.ts` | 74 | migrateLegacyFiles |
| `files/workspace-files.ts` | 29 | storagePath; WorkspaceFiles: path, list, read, write |
| `http/errors.ts` | 29 | Errors: catch |
| `http/operations.module.ts` | 23 | OperationsModule |
| `http/system.controller.ts` | 3 | Compatibility exports → implementation files |
| `identity/access-context.ts` | 14 | type AccessContext; currentWorkspace |
| `identity/account-credentials.ts` | 33 | AccountCredentials: lockedUser, confirm, token |
| `identity/account-helpers.ts` | 38 | inviteToken; inviteUrl; origin |
| `identity/account-status.service.ts` | 63 | AccountStatus: activeAdmin, status |
| `identity/account.controller.ts` | 36 | AccountController: profile, changePassword, remove |
| `identity/accounts.service.ts` | 59 | Accounts: lockedUser, confirm, token, createSession, setSession, authenticate, session, createWorkspaceInvite, listWorkspaceInvites, revokeWorkspaceInvite, resolveWorkspaceInvite, activeAdmin, status |
| `identity/accounts.ts` | 10 | Compatibility exports → implementation files |
| `identity/admin.controller.ts` | 36 | AdminController: users, status, recovery |
| `identity/auth.controller.ts` | 82 | AuthController: register, setup, login, me, logout, accept, recover |
| `identity/auth.ts` | 4 | Compatibility exports → implementation files |
| `identity/authentication.service.ts` | 76 | AuthenticationService: register, login, me, logout |
| `identity/guards/admin-guard.ts` | 18 | AdminGuard: canActivate |
| `identity/guards/auth-guard.ts` | 52 | AuthGuard: canActivate |
| `identity/guards/workspace-guard.ts` | 28 | WorkspaceGuard: canActivate |
| `identity/guards/workspace-permission.ts` | 3 | Shared definitions / exports |
| `identity/identity.module.ts` | 31 | IdentityModule |
| `identity/passwords.service.ts` | 57 | PasswordsService: recover, changePassword |
| `identity/profile.service.ts` | 44 | ProfileService: profile, remove |
| `identity/scope.ts` | 3 | Compatibility exports → implementation files |
| `identity/sessions.service.ts` | 41 | Sessions: createSession, setSession, authenticate, session |
| `identity/workspaces.ts` | 1 | Compatibility exports → implementation files |
| `infrastructure/backups.ts` | 3 | Compatibility exports → implementation files |
| `infrastructure/database.ts` | 43 | type Tx; Database: withWorkspace, onModuleInit, onModuleDestroy; event; dispatch |
| `infrastructure/infrastructure.module.ts` | 12 | InfrastructureModule |
| `infrastructure/request-limits.ts` | 50 | RequestLimits: auth, onModuleDestroy |
| `infrastructure/scoped-client.ts` | 68 | scopedClient |
| `infrastructure/security.ts` | 47 | equal; passwordHash; verifyPassword; encrypt; decrypt; redact |
| `infrastructure/storage.ts` | 3 | Compatibility exports → implementation files |
| `jobs/job-handler.ts` | 37 | JobHandler: handleJob |
| `jobs/outbox-publisher.ts` | 28 | OutboxPublisher: publish |
| `jobs/runtime.ts` | 125 | redisOptions; Runtime: handleJob, start, tick, reconcile, onModuleDestroy |
| `jobs/schedule-registry.ts` | 50 | ScheduleRegistry: reconcile |
| `jobs/scheduled-run.ts` | 36 | ScheduledRun: scheduledRun |
| `main.ts` | 37 | Shared definitions / exports |
| `migrate-storage.ts` | 10 | Shared definitions / exports |
| `operations/built-in.ts` | 103 | BuiltInOperations: execute |
| `operations/context.ts` | 11 | type OperationContext |
| `operations/operations.ts` | 87 | Operations: validateAI, validateNode, execute, simulate |
| `operations/preview.ts` | 6 | simulate |
| `providers/actions/calendar.ts` | 53 | CalendarActions: execute |
| `providers/actions/discord.ts` | 32 | DiscordActions: execute |
| `providers/actions/drive.ts` | 67 | DriveActions: execute |
| `providers/actions/gmail.ts` | 89 | GmailActions: execute |
| `providers/actions/outlook.ts` | 71 | OutlookActions: execute |
| `providers/actions/slack.ts` | 25 | SlackActions: execute |
| `providers/actions/telegram.ts` | 25 | TelegramActions: execute |
| `providers/email-batch.ts` | 36 | EmailBatchError; emailBatch |
| `providers/email-text.ts` | 25 | emailHtmlText |
| `providers/gmail-mailbox.ts` | 49 | GmailMailbox: page |
| `providers/gmail-message.ts` | 26 | gmailMessage |
| `providers/microsoft-client.ts` | 73 | MicrosoftClient: microsoft |
| `providers/microsoft-path.ts` | 6 | microsoftMessagePath |
| `providers/outlook-mailbox.ts` | 30 | OutlookMailbox: page |
| `providers/slack-client.ts` | 34 | SlackClient: slack |
| `providers/telegram-client.ts` | 26 | TelegramClient: telegram, telegramSnapshot |
| `system/health.controller.ts` | 42 | HealthController: bootstrap, health |
| `system/installation-integrations.controller.ts` | 35 | InstallationIntegrationsController: integrations, integration |
| `system/installation-settings.controller.ts` | 33 | InstallationSettingsController: settings, updateSettings |
| `system/retention.service.ts` | 40 | Retention: run |
| `triggers/email-admission.ts` | 53 | EmailAdmission: admitEmail |
| `triggers/email-filter.ts` | 44 | selectedGmailAccounts; gmailQuery; matchesEmail; triggerIdentity |
| `triggers/gmail-poller.ts` | 114 | GmailPoller: gmailWorkflow |
| `triggers/gmail-samples.ts` | 46 | GmailSamples: sample |
| `triggers/outlook-checkpoint.ts` | 62 | initialOutlookCheckpoint; readOutlookPage |
| `triggers/outlook-poller.ts` | 110 | OutlookPoller: outlookWorkflow |
| `triggers/outlook-samples.ts` | 19 | OutlookSamples: sample |
| `triggers/polling.ts` | 151 | Polling: tick |
| `triggers/readers/calendar.ts` | 63 | CalendarReader: read |
| `triggers/readers/file.ts` | 25 | FileReader: read |
| `triggers/readers/gmail.ts` | 131 | GmailReader: read |
| `triggers/readers/outlook.ts` | 18 | OutlookReader: read |
| `triggers/readers/slack.ts` | 51 | SlackReader: read |
| `triggers/readers/telegram.ts` | 37 | TelegramReader: read |
| `triggers/telegram-inbox.ts` | 73 | TelegramInbox: telegramInbox |
| `triggers/trigger-reader.ts` | 40 | TriggerReader: read |
| `triggers/trigger-samples.ts` | 28 | TriggerSamples: sample |
| `triggers/types.ts` | 2 | type Incoming |
| `worker.ts` | 13 | Shared definitions / exports |
| `workflows/catalog.controller.ts` | 3 | Compatibility exports → implementation files |
| `workflows/email-batch.ts` | 1 | Compatibility exports → implementation files |
| `workflows/email-text.ts` | 1 | Compatibility exports → implementation files |
| `workflows/email-trigger.ts` | 1 | Compatibility exports → implementation files |
| `workflows/engine.ts` | 1 | Compatibility exports → implementation files |
| `workflows/execution.module.ts` | 19 | ExecutionModule |
| `workflows/inbox-reset.service.ts` | 36 | InboxReset: resetInbox |
| `workflows/operations.ts` | 1 | Compatibility exports → implementation files |
| `workflows/outlook-trigger.ts` | 1 | Compatibility exports → implementation files |
| `workflows/polling.ts` | 1 | Compatibility exports → implementation files |
| `workflows/runs.controller.ts` | 1 | Compatibility exports → implementation files |
| `workflows/runtime.ts` | 1 | Compatibility exports → implementation files |
| `workflows/samples.controller.ts` | 16 | SamplesController: sample |
| `workflows/webhook.controller.ts` | 41 | WebhookController: receive |
| `workflows/workflow-drafts.service.ts` | 45 | WorkflowDrafts: create, update |
| `workflows/workflow-lifecycle.service.ts` | 48 | WorkflowLifecycle: disable, trash, restore, remove |
| `workflows/workflow-publishing.ts` | 129 | WorkflowPublishing: publish |
| `workflows/workflow-run-requests.ts` | 21 | WorkflowRunRequests: run |
| `workflows/workflow-status.ts` | 87 | WorkflowStatus: list, get |
| `workflows/workflow-transfer.service.ts` | 30 | WorkflowTransfer: import, export |
| `workflows/workflow-validation.ts` | 67 | WorkflowValidation: validate, definitionIssues |
| `workflows/workflows.controller.ts` | 98 | WorkflowsController: list, create, import, export, get, update, validate, enable, disable, resetInbox, trash, restore, remove, run |
| `workspaces/invite-acceptance.controller.ts` | 48 | InviteAcceptanceController: inviteDetails, acceptInvite |
| `workspaces/workspace-access.ts` | 38 | type WorkspaceRole; authorizedWorkspace; requireWorkspaceRole |
| `workspaces/workspace-core.service.ts` | 49 | WorkspaceCore: create, ensurePersonal, owned |
| `workspaces/workspace-defaults.ts` | 6 | Shared definitions / exports |
| `workspaces/workspace-invites.controller.ts` | 42 | WorkspaceInvitesController: invites, invite, regenerateInvite, revokeInvite |
| `workspaces/workspace-invites.service.ts` | 76 | WorkspaceInvites: createWorkspaceInvite, listWorkspaceInvites, revokeWorkspaceInvite, resolveWorkspaceInvite |
| `workspaces/workspace-lifecycle.service.ts` | 62 | WorkspaceLifecycle: stop, trash, restore, purge |
| `workspaces/workspace-maintenance.service.ts` | 26 | WorkspaceMaintenance: maintenance |
| `workspaces/workspace-members.controller.ts` | 80 | WorkspaceMembersController: members, addMember, role, removeMember |
| `workspaces/workspace-notes.controller.ts` | 58 | WorkspaceNotesController: notes, createNote, updateNote, deleteNote |
| `workspaces/workspace-settings.controller.ts` | 40 | WorkspaceSettingsController: get, update |
| `workspaces/workspace.controller.ts` | 86 | WorkspaceController: list, create, rename, trash, restore, purge |
| `workspaces/workspaces.service.ts` | 41 | Workspaces: create, ensurePersonal, owned, stop, trash, restore, purge, maintenance |

186 source files excluding config; 18 export-only compatibility paths. More files reflect separated responsibilities, not more application features.
