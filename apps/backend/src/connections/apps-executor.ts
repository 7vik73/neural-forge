import { OperationError, type JsonObject, type WorkflowNode } from '@forge/contracts';
import { google } from 'googleapis';
import type { Connections } from './connections.js';
import { providerFetch } from './transport.js';
const enc = encodeURIComponent;
export class AppExecutors {
  constructor(private readonly connections: Connections) {}
  async slack(id: string, method: string, body: object = {}, signal?: AbortSignal) {
    const { credentials } = await this.connections.get(id, 'slack');
    const result = await providerFetch(`https://slack.com/api/${method}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${credentials.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
    if (!result.ok) {
      const reason: Record<string, string> = {
        not_in_channel: 'Invite the Neural Forge bot to the selected Slack channel.',
        channel_not_found: 'Choose a Slack channel visible to this bot, then refresh its resources.',
        missing_scope: 'Add the required Slack bot scope and reinstall the app to the workspace.',
        restricted_action: 'The Slack app is not allowed to post in this channel.',
        invalid_auth: 'Reconnect Slack with the current Bot User OAuth Token.',
        not_authed: 'Reconnect Slack with the current Bot User OAuth Token.',
      };
      const detail = reason[result.error] || 'Check the bot scopes and channel membership.';
      throw new OperationError(
        `Slack rejected the request: ${detail}`,
        result.error === 'ratelimited',
        false,
        result.error === 'ratelimited' ? 60_000 : undefined,
      );
    }
    return result;
  }
  async execute(node: WorkflowNode, input: JsonObject, signal?: AbortSignal): Promise<JsonObject> {
    const [app, action] = node.type.split('.'),
      c = node.config,
      id = String(c.connectionId);
    if (app === 'drive') {
      const auth = await this.connections.google(id, 'drive'),
        drive = google.drive({ version: 'v3', auth });
      const options = { retry: false, timeout: 30000, signal };
      if (action === 'search')
        return {
          items:
            ((
              await drive.files.list(
                {
                  q: input.query ? String(input.query) : 'trashed=false',
                  pageSize: 100,
                  fields: 'files(id,name,mimeType)',
                },
                options,
              )
            ).data.files as any) ?? [],
        };
      if (action === 'read') {
        const metadata = (
          await drive.files.get(
            { fileId: String(c.fileId), fields: 'id,name,mimeType,size' },
            options,
          )
        ).data;
        const allowed = ['text/plain', 'text/markdown', 'text/csv', 'application/json'];
        if (!allowed.includes(metadata.mimeType ?? '') || Number(metadata.size ?? 0) > 20_971_520)
          throw new Error('Choose a supported UTF-8 text, Markdown, JSON or CSV file under 20 MB.');
        const result = await drive.files.get(
          { fileId: String(c.fileId), alt: 'media' },
          { ...options, responseType: 'text' },
        );
        return {
          id: metadata.id!,
          name: metadata.name!,
          text: typeof result.data === 'string' ? result.data : JSON.stringify(result.data),
        };
      }
      const media = { mimeType: 'text/plain', body: String(input.text ?? '') };
      const response =
        action === 'create'
          ? await drive.files.create(
              {
                requestBody: { name: String(input.name), mimeType: 'text/plain' },
                media,
                fields: 'id,name',
              },
              options,
            )
          : await drive.files.update(
              { fileId: String(c.fileId), media, fields: 'id,name' },
              options,
            );
      return { id: response.data.id!, name: response.data.name ?? '' };
    }
    if (app === 'calendar') {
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
    if (app === 'slack') {
      const result = await this.slack(
        id,
        action === 'read' ? 'conversations.history' : 'chat.postMessage',
        {
          channel: String(c.channelId),
          ...(action === 'read' ? { limit: 100 } : { text: String(input.text) }),
        },
        signal,
      );
      return action === 'read'
        ? { items: result.messages ?? [] }
        : { id: result.ts, text: result.message?.text ?? String(input.text) };
    }
    if (app === 'discord') {
      const { credentials } = await this.connections.get(id, 'discord');
      const url = new URL(credentials.webhook!);
      if (
        url.protocol !== 'https:' ||
        !['discord.com', 'discordapp.com'].includes(url.hostname) ||
        !/^\/api\/webhooks\/\d+\/[\w-]+$/.test(url.pathname)
      )
        throw new Error('Paste a valid Discord channel webhook URL.');
      url.search = '?wait=true';
      const result = await providerFetch(url.toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: String(input.text).slice(0, 2000),
          allowed_mentions: { parse: [] },
        }),
        signal,
      });
      return { id: result.id, text: result.content ?? '' };
    }
    if (app === 'outlook') {
      if (action === 'search') {
        const query = String(input.query ?? '').trim();
        // Older workflows only stored a query; keep treating it as an advanced search.
        const preset = String(c.searchPreset ?? (query ? 'advanced' : ''));
        const params = new URLSearchParams({
          '$top': '100',
          '$select': 'id,subject,from,bodyPreview,receivedDateTime,isRead',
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
          items: (await this.connections.microsoft(id, `me/messages?${params.toString()}`, undefined, undefined, signal)).value ?? [],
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
  async resources(id: string, kind: string, value?: string) {
    const record = await this.connections.get(id);
    if (record.kind === 'slack' && kind === 'channels') {
      const result = await this.slack(id, 'conversations.list', {
        limit: 200,
        exclude_archived: true,
      });
      return (result.channels ?? []).map((c: any) => ({ id: c.id, name: c.name }));
    }
    return [];
  }
}
