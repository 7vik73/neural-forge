# Email actions

Gmail Read, Outlook Read and Gmail Labels let users browse a connected mailbox without entering message IDs. Search results show the subject, sender, date and a short preview. Pages contain 25 emails; selections persist across pages and searches.

An action can select at most **50 emails**. “Select all matching emails” selects every match only when the complete search has 50 or fewer results. Otherwise narrow the search or select up to 50 individually. Counts are verified up to this boundary rather than taken from provider estimates.

The selection is fixed when saved. Later runs retrieve those same emails, not new search matches. Changing the connected account clears the selection. Drafts store IDs and display summaries, never full message bodies or credentials.

For automatic workflows, choose **Use an email from an earlier step**. To process a search result or a Read result containing multiple emails, add **For each item**, choose the email list, and use **Current email in a For each item step** for a Read or Labels action inside it. Other actions can use **Current email body in a list**.

Read actions return an `items` list and per-email `outcomes`. A single email also preserves the existing `id`, `subject`, `text` and `from` outputs. Multiple-email results do not expose a misleading single email. Reading retrieves content without marking emails read. If some emails are missing or inaccessible, the step fails and retains successful results and per-email errors for inspection. Gmail Labels applies the entered labels to all selected emails; Test mode simulates every label change.

## Outlook triggers

New Outlook triggers offer **New emails only** and **Last 7 days, then new emails**. The latter is the default for newly created triggers. Previously saved triggers without this setting continue watching new emails only.

On first activation for an account, the backend records a fixed UTC boundary. Each polling page commits its events and continuation checkpoint together. Events wait for available execution slots, so a catch-up containing more than 50 emails is processed as separate runs rather than one oversized action.

Event identities survive normal republishing, restarts, disabling/re-enabling and run-history deletion. Changing the history option does not replay already tracked mail. Connecting another account starts its own checkpoint. Read-only sample fetching does not advance live checkpoints.

The Templates page includes selected Outlook reading, incoming-email summaries and optional summary delivery. Created workflows stay disabled and require appropriate accounts, recipients and AI settings. Turning on a history-enabled delivery workflow can send messages for existing emails as well as future arrivals.

## Verification

Email selection, batching and provider pagination have mocked unit tests. Isolated database tests cover Outlook event staging, capacity limits and duplicate prevention. Browser tests in `tests/browser/email-actions.spec.ts` cover advanced-tool visibility and fixed selections across pages and account changes.

Mocked tests do not prove delivery through real Gmail or Outlook accounts. Real sends and label changes should be checked only with nominated test accounts and destinations.
