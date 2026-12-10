import { type JsonObject, type WorkflowNode } from '@forge/contracts';
import { google } from 'googleapis';
import { Connections } from '../../connections/connections.js';
import { gmailMessage } from '../../operations/operations.js';
import { matchesEmail } from '../email-filter.js';
import type { Incoming } from '../types.js';
export class GmailReader {
  constructor(private readonly connections: Connections) {}
  async read(
    node: WorkflowNode,
    previous?: JsonObject,
  ): Promise<{ events: Incoming[]; checkpoint: JsonObject }> {
    const initialized = previous?.initialized === true;
    const events: Incoming[] = [];
    switch (node.type) {
      case 'trigger.gmail': {
        const gmail = google.gmail({
          version: 'v1',
          auth: await this.connections.google(String(node.config.connectionId), 'gmail'),
        });
        const opts = { retry: false, timeout: 30_000 };
        if (!initialized) {
          const profile = await gmail.users.getProfile({ userId: 'me' }, opts);
          return {
            events,
            checkpoint: {
              initialized: true,
              historyId: profile.data.historyId!,
              account: profile.data.emailAddress || String(node.config.connectionId),
            },
          };
        }
        let pageToken: string | undefined;
        let historyId = String(previous?.historyId);
        const ids = new Set<string>();
        do {
          const result = await gmail.users.history
            .list(
              {
                userId: 'me',
                startHistoryId: String(previous?.historyId),
                historyTypes: ['messageAdded'],
                maxResults: 100,
                pageToken,
              },
              opts,
            )
            .catch((error: any) => {
              if (error.code === 404 || error.response?.status === 404)
                throw new Error(
                  'Gmail history checkpoint expired. Review pending emails, then reset this inbox to watch new emails from now. Pending emails will be skipped.',
                );
              throw error;
            });
          for (const history of result.data.history ?? [])
            for (const item of history.messagesAdded ?? [])
              if (item.message?.id) ids.add(item.message.id);
          pageToken = result.data.nextPageToken ?? undefined;
          historyId = result.data.historyId ?? historyId;
          if (pageToken && result.data.history?.at(-1)?.id) {
            historyId = result.data.history.at(-1)!.id!;
            pageToken = undefined;
          }
          if (ids.size > 1000)
            throw new Error(
              'More than 1,000 new messages are pending. Narrow the Gmail search before continuing.',
            );
        } while (pageToken);
        const messages = [];
        for (const id of ids)
          messages.push(
            (await gmail.users.messages.get({ userId: 'me', id, format: 'full' }, opts)).data,
          );
        let matching: Set<string> | undefined;
        const advanced =
          node.config.filterMode === 'advanced' || (!node.config.filterMode && !!node.config.query);
        if (advanced && messages.length) {
          matching = new Set();
          let queryToken: string | undefined;
          const earliest =
            Math.floor(
              Math.min(...messages.map((m) => Number(m.internalDate || Date.now()))) / 1000,
            ) - 1;
          do {
            const response = await gmail.users.messages.list(
              {
                userId: 'me',
                q: `(${String(node.config.query || 'in:inbox')}) after:${earliest}`,
                maxResults: 500,
                pageToken: queryToken,
              },
              opts,
            );
            for (const message of response.data.messages || [])
              if (message.id && ids.has(message.id)) matching.add(message.id);
            queryToken = response.data.nextPageToken || undefined;
          } while (queryToken && matching.size < ids.size);
        }
        let labelId = String(node.config.label || '');
        if (!advanced && node.config.filterMode === 'filters' && labelId) {
          const labels = (await gmail.users.labels.list({ userId: 'me' }, opts)).data.labels || [];
          labelId =
            labels.find(
              (label) =>
                label.id === labelId || label.name?.toLowerCase() === labelId.toLowerCase(),
            )?.id || '__missing_label';
        }
        for (const message of messages) {
          const labels = message.labelIds || [];
          if (
            matching
              ? !matching.has(message.id!)
              : !labels.includes('INBOX') || (!!labelId && !labels.includes(labelId))
          )
            continue;
          const input = gmailMessage(message);
          if (matchesEmail(input, node.config)) events.push({ key: message.id!, input });
        }
        return {
          events,
          checkpoint: {
            initialized: true,
            historyId,
            account: String(previous?.account || node.config.connectionId),
          },
        };
      }
    }
    return { events, checkpoint: { initialized: true } };
  }
}
