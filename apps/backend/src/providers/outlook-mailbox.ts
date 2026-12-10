import type { EmailSummary } from '@forge/contracts';
import type { Connections } from '../connections/connections.js';
import { microsoftMessagePath } from './microsoft-path.js';
export class OutlookMailbox {
  constructor(private readonly connections: Connections) {}
  async page(connectionId: string, query: string, token = '', limit = 25) {
    const params = new URLSearchParams({
      $top: String(limit),
      $select: 'id,subject,from,receivedDateTime,bodyPreview',
    });
    if (query) params.set('$search', `"${query.replace(/["\\]/g, '')}"`);
    else params.set('$orderby', 'receivedDateTime desc');
    const result = await this.connections.microsoft(
      connectionId,
      token ? microsoftMessagePath(token) : `me/messages?${params}`,
    );
    return {
      items: (result.value || []).map(
        (m: any): EmailSummary => ({
          id: m.id,
          subject: String(m.subject || '').slice(0, 1000),
          from: String(m.from?.emailAddress?.address || '').slice(0, 1000),
          receivedAt: m.receivedDateTime || '',
          preview: String(m.bodyPreview || '').slice(0, 300),
        }),
      ),
      next: result['@odata.nextLink'] || '',
    };
  }
}
