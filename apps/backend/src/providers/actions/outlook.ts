import { type JsonObject, type WorkflowNode } from '@forge/contracts';
import type { Connections } from '../../connections/connections.js';
const enc = encodeURIComponent;
export class OutlookActions {
  constructor(private readonly connections: Connections) {}
  async execute(node: WorkflowNode, input: JsonObject, signal?: AbortSignal): Promise<JsonObject> {
    const [, action] = node.type.split('.'),
      c = node.config,
      id = String(c.connectionId);
    {
      if (action === 'search') {
        const query = String(input.query ?? '').trim();
        // Older workflows only stored a query; keep treating it as an advanced search.
        const preset = String(c.searchPreset ?? (query ? 'advanced' : ''));
        const params = new URLSearchParams({
          $top: '100',
          $select: 'id,subject,from,bodyPreview,receivedDateTime,isRead',
        });
        if (preset === 'unread') params.set('$filter', 'isRead eq false');
        if (preset === 'last7' || preset === 'last30') {
          const days = preset === 'last7' ? 7 : 30;
          const since = new Date(Date.now() - days * 86_400_000).toISOString();
          params.set('$filter', `receivedDateTime ge ${since}`);
        }
        if (preset === 'advanced' && query)
          params.set('$search', `"${query.replace(/["\\]/g, '')}"`);
        return {
          items:
            (
              await this.connections.microsoft(
                id,
                `me/messages?${params.toString()}`,
                undefined,
                undefined,
                signal,
              )
            ).value ?? [],
        };
      }
      if (action === 'read') {
        const m = await this.connections.microsoft(
          id,
          `me/messages/${enc(String(input.id))}`,
          undefined,
          undefined,
          signal,
        );
        return {
          id: m.id,
          subject: m.subject ?? '',
          text: m.body?.content ?? '',
          from: m.from?.emailAddress?.address ?? '',
        };
      }
      const message = {
        subject: String(input.subject),
        body: { contentType: 'Text', content: String(input.text) },
        toRecipients: [{ emailAddress: { address: String(c.to) } }],
      };
      const result = await this.connections.microsoft(
        id,
        action === 'draft' ? 'me/messages' : 'me/sendMail',
        action === 'draft' ? message : { message, saveToSentItems: true },
        'POST',
        signal,
      );
      return { id: result?.id ?? 'sent' };
    }
    throw new Error('This app action is not supported.');
  }
}
