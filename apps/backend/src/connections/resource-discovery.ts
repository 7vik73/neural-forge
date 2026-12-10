import { google } from 'googleapis';
import type { Connections } from './connections.js';
export class ResourceDiscovery {
  constructor(private readonly connections: Connections) {}
  async resources(id: string, kind: string, value?: string) {
    if (kind === 'chats') {
      const messages = await this.connections.telegram(id, 'getUpdates', {
        limit: 100,
        timeout: 0,
      });
      const chats = new Map<string, { id: string; name: string }>();
      for (const update of messages) {
        const chat = update.message?.chat;
        if (chat)
          chats.set(String(chat.id), {
            id: String(chat.id),
            name: chat.title ?? chat.first_name ?? String(chat.id),
          });
      }
      return [...chats.values()];
    }
    const connection = await this.connections.get(id);
    if (connection.kind !== 'google') return this.connections.apps.resources(id, kind, value);
    const app = (
      {
        'drive-files': 'drive',
        calendars: 'calendar',
        labels: 'gmail',
      } as Record<string, string>
    )[kind];
    if (!app) return [];
    const auth = await this.connections.google(id, app);
    if (kind === 'drive-files')
      return (
        (
          await google.drive({ version: 'v3', auth }).files.list({
            q: "trashed=false and (mimeType='text/plain' or mimeType='text/markdown' or mimeType='application/json' or mimeType='text/csv')",
            pageSize: 100,
            fields: 'files(id,name)',
          })
        ).data.files ?? []
      );
    if (kind === 'calendars')
      return (
        (
          await google.calendar({ version: 'v3', auth }).calendarList.list({ maxResults: 250 })
        ).data.items?.map((c) => ({ id: c.id, name: c.summary ?? c.id })) ?? []
      );
    if (kind === 'labels')
      return (
        (await google.gmail({ version: 'v1', auth }).users.labels.list({ userId: 'me' })).data
          .labels ?? []
      );
    return [];
  }
}
