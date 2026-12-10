import { type JsonObject, type WorkflowNode } from '@forge/contracts';
import { google } from 'googleapis';
import type { Connections } from '../../connections/connections.js';
export class CalendarActions {
  constructor(private readonly connections: Connections) {}
  async execute(node: WorkflowNode, input: JsonObject, signal?: AbortSignal): Promise<JsonObject> {
    const [, action] = node.type.split('.'),
      c = node.config,
      id = String(c.connectionId);
    {
      const calendar = google.calendar({
          version: 'v3',
          auth: await this.connections.google(id, 'calendar'),
        }),
        calendarId = String(c.calendarId),
        opts = { retry: false, timeout: 30000, signal };
      if (action === 'list')
        return {
          items:
            ((
              await calendar.events.list(
                {
                  calendarId,
                  maxResults: 250,
                  singleEvents: true,
                  timeMin: new Date().toISOString(),
                  orderBy: 'startTime',
                },
                opts,
              )
            ).data.items as any) ?? [],
        };
      const start = new Date(String(input.start)),
        end = new Date(String(input.end));
      if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start)
        throw new Error('Choose valid event start and end times.');
      const requestBody = {
        summary: String(input.title),
        start: { dateTime: start.toISOString() },
        end: { dateTime: end.toISOString() },
      };
      const result =
        action === 'create'
          ? await calendar.events.insert({ calendarId, requestBody }, opts)
          : await calendar.events.patch(
              { calendarId, eventId: String(input.eventId), requestBody },
              opts,
            );
      return { id: result.data.id!, link: result.data.htmlLink ?? '' };
    }
    throw new Error('This app action is not supported.');
  }
}
