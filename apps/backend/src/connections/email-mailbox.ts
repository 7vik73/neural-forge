import { google } from 'googleapis';
import type { EmailPage, EmailSummary } from '@forge/contracts';
import { currentWorkspace } from '../identity/scope.js';
import { decrypt, encrypt } from '../infrastructure/security.js';
import type { Connections } from './connections.js';

export type EmailProvider = 'gmail' | 'outlook';
export function microsoftMessagePath(url: string) {
  const parsed = new URL(url, 'https://graph.microsoft.com/v1.0/');
  if (parsed.origin !== 'https://graph.microsoft.com' || !parsed.pathname.startsWith('/v1.0/me/'))
    throw new Error('The email provider returned an invalid page.');
  return parsed.pathname.slice('/v1.0/'.length) + parsed.search;
}
export class EmailMailbox {
  constructor(private readonly connections: Connections) {}

  private async page(
    provider: EmailProvider,
    connectionId: string,
    query: string,
    token = '',
    limit = 25,
  ) {
    if (provider === 'gmail') {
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
    if (cursor) {
      let saved: Record<string, string>;
      try {
        saved = decrypt(cursor);
      } catch {
        throw new Error('This email page expired. Refresh the list.');
      }
      if (
        saved.workspace !== currentWorkspace() ||
        saved.provider !== provider ||
        saved.connection !== connectionId ||
        saved.query !== query ||
        Number(saved.expires) < Date.now()
      )
        throw new Error('This email page expired or belongs to another search. Refresh the list.');
      token = saved.token!;
    }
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
