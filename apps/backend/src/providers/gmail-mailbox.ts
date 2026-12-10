import type { EmailSummary } from '@forge/contracts';
import { google } from 'googleapis';
import type { Connections } from '../connections/connections.js';
export class GmailMailbox {
  constructor(private readonly connections: Connections) {}
  async page(connectionId: string, query: string, token = '', limit = 25) {
    const gmail = google.gmail({
      version: 'v1',
      auth: await this.connections.google(connectionId, 'gmail'),
    });
    const opts = { retry: false, timeout: 30_000 };
    const result = await gmail.users.messages.list(
      {
        userId: 'me',
        q: query || 'in:anywhere -in:trash -in:spam',
        maxResults: limit,
        pageToken: token || undefined,
      },
      opts,
    );
    const items = await Promise.all(
      (result.data.messages || []).map(async (m): Promise<EmailSummary> => {
        const message = (
          await gmail.users.messages.get(
            {
              userId: 'me',
              id: m.id!,
              format: 'metadata',
              metadataHeaders: ['Subject', 'From', 'Date'],
            },
            opts,
          )
        ).data;
        const header = (name: string) =>
          message.payload?.headers?.find((h) => h.name?.toLowerCase() === name)?.value || '';
        return {
          id: m.id!,
          subject: header('subject').slice(0, 1000),
          from: header('from').slice(0, 1000),
          receivedAt: message.internalDate
            ? new Date(Number(message.internalDate)).toISOString()
            : header('date').slice(0, 100),
          preview: (message.snippet || '').slice(0, 300),
        };
      }),
    );
    return { items, next: result.data.nextPageToken || '' };
  }
}
