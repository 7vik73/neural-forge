import { type Json, type JsonObject, type WorkflowNode } from '@forge/contracts';
import { google } from 'googleapis';
import { Connections } from '../../connections/connections.js';
import { gmailMessage } from '../gmail-message.js';
const asText = (value: Json | undefined) =>
  typeof value === 'string' ? value : value == null ? '' : JSON.stringify(value);
export class GmailActions {
  constructor(private readonly connections: Connections) {}
  async execute(node: WorkflowNode, input: JsonObject, signal?: AbortSignal): Promise<JsonObject> {
    const gmail = google.gmail({
      version: 'v1',
      auth: await this.connections.google(String(node.config.connectionId), 'gmail'),
    });
    const opts = { retry: false, timeout: 30_000, signal };
    switch (node.type) {
      case 'gmail.search': {
        const list = await gmail.users.messages.list(
          { userId: 'me', q: asText(input.query), maxResults: 50 },
          opts,
        );
        const items = await Promise.all(
          (list.data.messages ?? []).map(async (m) =>
            gmailMessage(
              (await gmail.users.messages.get({ userId: 'me', id: m.id!, format: 'full' }, opts))
                .data,
            ),
          ),
        );
        return { items };
      }
      case 'gmail.read':
        return gmailMessage(
          (
            await gmail.users.messages.get(
              { userId: 'me', id: asText(input.id), format: 'full' },
              opts,
            )
          ).data,
        );
      case 'gmail.label': {
        const existing = (await gmail.users.labels.list({ userId: 'me' }, opts)).data.labels ?? [];
        const ids: string[] = [];
        for (const name of asText(input.labels)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)) {
          const match = existing.find((l) => l.name === name || l.id === name);
          ids.push(
            match?.id ??
              (
                await gmail.users.labels.create(
                  {
                    userId: 'me',
                    requestBody: {
                      name,
                      labelListVisibility: 'labelShow',
                      messageListVisibility: 'show',
                    },
                  },
                  opts,
                )
              ).data.id!,
          );
        }
        await gmail.users.messages.modify(
          { userId: 'me', id: asText(input.id), requestBody: { addLabelIds: ids } },
          opts,
        );
        return { id: asText(input.id) };
      }
      default: {
        const to = String(node.config.to).replace(/[\r\n]/g, '');
        const subject = Buffer.from(asText(input.subject)).toString('base64');
        const body = Buffer.from(asText(input.text)).toString('base64');
        const raw = Buffer.from(
          `To: ${to}\r\nSubject: =?UTF-8?B?${subject}?=\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${body}`,
        ).toString('base64url');
        const result =
          node.type === 'gmail.draft'
            ? await gmail.users.drafts.create(
                { userId: 'me', requestBody: { message: { raw } } },
                opts,
              )
            : await gmail.users.messages.send({ userId: 'me', requestBody: { raw } }, opts);
        return { id: result.data.id ?? '' };
      }
    }
  }
}
