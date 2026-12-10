import { type JsonObject, type WorkflowNode } from '@forge/contracts';
import { google } from 'googleapis';
import { Connections } from '../../connections/connections.js';
import type { Incoming } from '../types.js';
export class CalendarReader {
  constructor(private readonly connections: Connections) {}
  async read(
    node: WorkflowNode,
    previous?: JsonObject,
  ): Promise<{ events: Incoming[]; checkpoint: JsonObject }> {
    const initialized = previous?.initialized === true;
    const events: Incoming[] = [];
    switch (node.type) {
      case 'trigger.calendar': {
        const calendar = google.calendar({
          version: 'v3',
          auth: await this.connections.google(String(node.config.connectionId), 'calendar'),
        });
        let pageToken: string | undefined,
          syncToken = String(previous?.syncToken ?? ''),
          count = 0;
        const baseline = String(previous?.baseline ?? new Date().toISOString());
        do {
          const response = await calendar.events.list(
            {
              calendarId: String(node.config.calendarId),
              maxResults: 250,
              ...(initialized && syncToken ? { syncToken } : {}),
              ...(pageToken ? { pageToken } : {}),
            },
            { retry: false, timeout: 30000 },
          );
          for (const e of response.data.items ?? []) {
            count++;
            if (
              initialized &&
              e.id &&
              e.status !== 'cancelled' &&
              String(e.created ?? '') > baseline
            )
              events.push({
                key: e.id,
                input: {
                  id: e.id,
                  title: e.summary ?? '',
                  start: e.start?.dateTime ?? e.start?.date ?? '',
                  end: e.end?.dateTime ?? e.end?.date ?? '',
                },
              });
          }
          pageToken = response.data.nextPageToken ?? undefined;
          if (response.data.nextSyncToken) syncToken = response.data.nextSyncToken;
          if (count > 1000)
            throw new Error(
              'More than 1,000 calendar changes are pending. Choose a smaller calendar.',
            );
        } while (pageToken);
        return { events, checkpoint: { initialized: true, syncToken, baseline } };
      }
    }
    return { events, checkpoint: { initialized: true } };
  }
}
