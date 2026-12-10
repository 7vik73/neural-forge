import type { WorkflowNode } from '@forge/contracts';
import { google } from 'googleapis';
import { Connections } from '../connections/connections.js';
import { gmailMessage } from '../operations/operations.js';
import { gmailQuery, matchesEmail, selectedGmailAccounts } from './email-filter.js';
export class GmailSamples {
  constructor(private readonly connections: Connections) {}
  async sample(trigger: WorkflowNode) {
    const samples = [];
    const errors = [];
    for (const connectionId of selectedGmailAccounts(trigger)) {
      try {
        const auth = await this.connections.google(connectionId, 'gmail'),
          gmail = google.gmail({ version: 'v1', auth }),
          options = { retry: false, timeout: 30_000 };
        const list = await gmail.users.messages.list(
          { userId: 'me', q: gmailQuery(trigger.config), maxResults: 5 },
          options,
        );
        const profile = await gmail.users.getProfile({ userId: 'me' }, options);
        for (const message of list.data.messages || []) {
          const input = {
            ...gmailMessage(
              (
                await gmail.users.messages.get(
                  { userId: 'me', id: message.id!, format: 'full' },
                  options,
                )
              ).data,
            ),
            connectionId,
            account: profile.data.emailAddress || connectionId,
          };
          if (matchesEmail(input, trigger.config)) samples.push(input);
        }
      } catch (error) {
        errors.push({ connectionId, message: (error as Error).message });
      }
    }
    return {
      samples,
      errors,
      notice: 'Read-only sample. No messages sent and no live checkpoints changed.',
    };
  }
}
