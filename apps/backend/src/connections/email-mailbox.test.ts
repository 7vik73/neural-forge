import { afterAll, beforeEach, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn() }));
vi.mock('googleapis', () => ({ google: { gmail: () => ({ users: { messages: mock } }) } }));
import { EmailMailbox } from './email-mailbox.js';
import { config } from '../config.js';
import { accessScope } from '../identity/scope.js';
const key = config.encryptionKey;
config.encryptionKey = 'ab'.repeat(32);
afterAll(() => {
  config.encryptionKey = key;
});
const connections = { google: vi.fn(), microsoft: vi.fn(), assertNode: vi.fn() };
const mailbox = new EmailMailbox(connections as any);
const within = <T>(fn: () => T) => accessScope.run({ workspaceId: 'workspace' }, fn);
let count = 40;
beforeEach(() => {
  vi.resetAllMocks();
  count = 40;
  mock.list.mockImplementation(async ({ maxResults, pageToken }) => {
    const start = Number(pageToken || 0),
      end = Math.min(count, start + maxResults);
    return {
      data: {
        messages: Array.from({ length: end - start }, (_, i) => ({ id: String(start + i) })),
        ...(end < count ? { nextPageToken: String(end) } : {}),
        resultSizeEstimate: 999999,
      },
    };
  });
  mock.get.mockImplementation(async ({ id }) => ({
    data: {
      id,
      internalDate: '1796850000000',
      snippet: 'Short preview',
      payload: {
        headers: [
          { name: 'Subject', value: `Email ${id}` },
          { name: 'From', value: 'sender@example.com' },
        ],
      },
    },
  }));
  connections.microsoft.mockImplementation(async (_id, path) => {
    const p = new URL(path, 'https://graph.microsoft.com/v1.0/'),
      start = Number(p.searchParams.get('offset') || 0),
      end = Math.min(count, start + Number(p.searchParams.get('$top')));
    return {
      value: Array.from({ length: end - start }, (_, i) => ({
        id: String(start + i),
        subject: `Email ${start + i}`,
        from: { emailAddress: { address: 'sender@example.com' } },
      })),
      ...(end < count
        ? {
            '@odata.nextLink': `https://graph.microsoft.com/v1.0/me/messages?$top=25&offset=${end}`,
          }
        : {}),
    };
  });
});
it.each(['gmail', 'outlook'] as const)(
  '%s browses pages of 25 and selects every match across pages',
  async (provider) =>
    within(async () => {
      const first = await mailbox.browse(provider, 'account', 'invoice');
      expect(first.items).toHaveLength(25);
      expect(first.matchCount).toBe(40);
      const second = await mailbox.browse(provider, 'account', 'invoice', first.cursor);
      expect(second.items[0]!.id).toBe('25');
      const all = await mailbox.browse(provider, 'account', 'invoice', '', true);
      expect(all.items).toHaveLength(40);
      expect(all.cursor).toBeUndefined();
      expect(all.items[0]).not.toHaveProperty('text');
    }),
);
it.each(['gmail', 'outlook'] as const)(
  '%s refuses select-all above 50 while allowing browsing',
  async (provider) =>
    within(async () => {
      count = 80;
      const result = await mailbox.browse(provider, 'account', '');
      expect(result.moreThanLimit).toBe(true);
      expect(result.matchCount).toBeNull();
      await expect(mailbox.browse(provider, 'account', '', '', true)).rejects.toThrow(
        'More than 50',
      );
      count = 50;
      expect((await mailbox.browse(provider, 'account', '', '', true)).items).toHaveLength(50);
    }),
);
it('binds cursors to account, search and workspace', async () =>
  within(async () => {
    const result = await mailbox.browse('gmail', 'account', 'invoice');
    await expect(mailbox.browse('gmail', 'other', 'invoice', result.cursor)).rejects.toThrow(
      'another search',
    );
    await expect(mailbox.browse('gmail', 'account', 'other', result.cursor)).rejects.toThrow(
      'another search',
    );
    await accessScope.run({ workspaceId: 'other' }, async () =>
      expect(mailbox.browse('gmail', 'account', 'invoice', result.cursor)).rejects.toThrow(
        'another search',
      ),
    );
  }));
it('rejects unavailable accounts before contacting a provider', async () =>
  within(async () => {
    connections.assertNode.mockRejectedValue(new Error('Reconnect this account'));
    await expect(mailbox.browse('gmail', 'account', '')).rejects.toThrow('Reconnect');
    expect(mock.list).not.toHaveBeenCalled();
  }));
