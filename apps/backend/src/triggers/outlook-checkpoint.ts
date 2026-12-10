import type { JsonObject, WorkflowNode } from '@forge/contracts';
import type { Connections } from '../connections/connections.js';
import { microsoftMessagePath } from '../connections/email-mailbox.js';

export function initialOutlookCheckpoint(trigger: WorkflowNode, now = new Date()): JsonObject {
  return {
    initialized: false,
    baseline: new Date(
      now.getTime() - (trigger.config.initialHistory === 'last7' ? 7 * 86_400_000 : 0),
    ).toISOString(),
    activatedAt: now.toISOString(),
  };
}
export async function readOutlookPage(
  connections: Connections,
  trigger: WorkflowNode,
  previous: JsonObject,
) {
  const params = new URLSearchParams({
    $select: 'id,subject,from,body,receivedDateTime',
    $top: '100',
  });
  const path = String(
    previous.next || previous.delta || `me/mailFolders/Inbox/messages/delta?${params}`,
  );
  const result = await connections.microsoft(String(trigger.config.connectionId), path);
  const events: { key: string; input: JsonObject }[] = [];
  for (const message of result.value || []) {
    if (
      !message['@removed'] &&
      message.id &&
      new Date(message.receivedDateTime).getTime() >= new Date(String(previous.baseline)).getTime()
    )
      events.push({
        key: message.id,
        input: {
          id: message.id,
          subject: message.subject || '',
          from: message.from?.emailAddress?.address || '',
          text: message.body?.content || '',
          receivedAt: message.receivedDateTime || '',
        },
      });
  }
  const next = result['@odata.nextLink'] ? microsoftMessagePath(result['@odata.nextLink']) : '';
  const delta = result['@odata.deltaLink']
    ? microsoftMessagePath(result['@odata.deltaLink'])
    : previous.delta || '';
  if (!next && !delta)
    throw new Error('Outlook did not return a continuation checkpoint. Retry this poll.');
  return {
    events,
    checkpoint: {
      ...previous,
      next,
      delta,
      initialized: !next,
      error: '',
      lastCheckedAt: new Date().toISOString(),
    } as JsonObject,
  };
}
