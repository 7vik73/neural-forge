import type { EmailPage, EmailSummary } from '@forge/contracts';
import { currentWorkspace } from '../identity/access-context.js';
import { encrypt } from '../infrastructure/security.js';
import { GmailMailbox } from '../providers/gmail-mailbox.js';
import { OutlookMailbox } from '../providers/outlook-mailbox.js';
import type { Connections } from './connections.js';
import { readEmailCursor } from './email-cursor.js';
export type EmailProvider = 'gmail' | 'outlook';
export { microsoftMessagePath } from '../providers/microsoft-path.js';
export class EmailMailbox {
  private readonly gmail: GmailMailbox;
  private readonly outlook: OutlookMailbox;
  constructor(private readonly connections: Connections) {
    this.gmail = new GmailMailbox(connections);
    this.outlook = new OutlookMailbox(connections);
  }
  private page(
    provider: EmailProvider,
    connectionId: string,
    query: string,
    token = '',
    limit = 25,
  ) {
    return (provider === 'gmail' ? this.gmail : this.outlook).page(
      connectionId,
      query,
      token,
      limit,
    );
  }
  async browse(
    provider: EmailProvider,
    connectionId: string,
    query: string,
    cursor = '',
    all = false,
  ): Promise<EmailPage> {
    await this.connections.assertNode(
      {
        id: 'email-browser',
        type: `${provider}.read`,
        version: 1,
        label: 'Browse emails',
        inputs: {},
        config: { connectionId },
      },
      false,
    );
    let token = '';
    if (cursor) token = readEmailCursor(cursor, provider, connectionId, query);
    // Count only up to 51. Gmail estimates must not masquerade as exact counts.
    const matches: EmailSummary[] = [];
    let next = '';
    do {
      const p = await this.page(provider, connectionId, query, next, 51 - matches.length);
      matches.push(...p.items);
      if (next && p.next === next)
        throw new Error('The email provider repeated a page. Refresh the list.');
      next = p.next;
    } while (next && matches.length < 51);
    const moreThanLimit = matches.length > 50 || !!next;
    if (all && moreThanLimit)
      throw new Error(
        'More than 50 emails match. Narrow the search, or select up to 50 emails individually.',
      );
    const p = all
      ? { items: matches, next: '' }
      : await this.page(provider, connectionId, query, token);
    return {
      items: p.items,
      matchCount: moreThanLimit ? null : matches.length,
      moreThanLimit,
      selectionLimit: 50,
      ...(p.next
        ? {
            cursor: encrypt({
              workspace: currentWorkspace(),
              provider,
              connection: connectionId,
              query,
              token: p.next,
              expires: String(Date.now() + 900_000),
            }),
          }
        : {}),
    };
  }
}
