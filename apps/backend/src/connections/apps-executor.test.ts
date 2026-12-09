import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createNode, catalog } from '@forge/connectors';
const mock = vi.hoisted(() => ({
  fetch: vi.fn(),
  drive: { files: { list: vi.fn(), get: vi.fn(), create: vi.fn(), update: vi.fn() } },
  calendar: { events: { list: vi.fn(), insert: vi.fn(), patch: vi.fn() } },
}));
vi.mock('./transport.js', () => ({ providerFetch: mock.fetch }));
vi.mock('googleapis', () => ({
  google: { drive: () => mock.drive, calendar: () => mock.calendar },
}));
import { AppExecutors } from './apps-executor.js';
const connection = { get: vi.fn(), google: vi.fn(), microsoft: vi.fn() };
const apps = new AppExecutors(connection as any);
beforeEach(() => {
  vi.resetAllMocks();
  connection.get.mockImplementation(async (id, kind) => ({
    id,
    kind,
    credentials: {
      token: 'synthetic-token',
      webhook: 'https://discord.com/api/webhooks/123456/demo-token',
    },
  }));
  connection.google.mockResolvedValue({});
  connection.microsoft.mockResolvedValue({ id: 'message', value: [{ id: 'row', name: 'Table' }] });
  mock.fetch.mockResolvedValue({
    ok: true,
    id: 'result',
    ts: '123',
    message: { text: 'Demo' },
    content: 'Demo',
    results: [{ id: 'record', type: 'page' }],
  });
  mock.drive.files.list.mockResolvedValue({ data: { files: [{ id: 'file', name: 'demo.txt' }] } });
  mock.drive.files.get.mockImplementation(async (args) =>
    args.alt
      ? { data: 'Public demo text' }
      : { data: { id: 'file', name: 'demo.txt', mimeType: 'text/plain', size: '10' } },
  );
  mock.drive.files.create.mockResolvedValue({ data: { id: 'created', name: 'demo.txt' } });
  mock.drive.files.update.mockResolvedValue({ data: { id: 'updated' } });
  mock.calendar.events.list.mockResolvedValue({ data: { items: [{ id: 'event' }] } });
  mock.calendar.events.insert.mockResolvedValue({
    data: { id: 'event', htmlLink: 'https://example.com/event' },
  });
  mock.calendar.events.patch.mockResolvedValue({ data: { id: 'event' } });
});
afterEach(() => vi.restoreAllMocks());
const cases: [string, any, any][] = [
  ['drive.search', {}, { query: 'trashed=false' }],
  ['drive.read', { fileId: 'file' }, {}],
  ['drive.create', {}, { name: 'demo.txt', text: 'Demo' }],
  ['drive.update', { fileId: 'file' }, { text: 'Demo' }],
  ['calendar.list', { calendarId: 'primary' }, {}],
  [
    'calendar.create',
    { calendarId: 'primary' },
    { title: 'Demo', start: '2026-10-22T10:00:00Z', end: '2026-10-22T11:00:00Z' },
  ],
  [
    'calendar.update',
    { calendarId: 'primary' },
    { eventId: 'event', title: 'Demo', start: '2026-10-22T10:00:00Z', end: '2026-10-22T11:00:00Z' },
  ],
  ['slack.read', { channelId: 'channel' }, {}],
  ['slack.send', { channelId: 'channel' }, { text: 'Demo' }],
  ['discord.send', {}, { text: 'Demo' }],
  ['outlook.search', {}, { query: 'Demo' }],
  ['outlook.read', {}, { id: 'message' }],
  ['outlook.draft', { to: 'demo@example.invalid' }, { subject: 'Demo', text: 'Demo' }],
  ['outlook.send', { to: 'demo@example.invalid' }, { subject: 'Demo', text: 'Demo' }],
];
it.each(cases)(
  'executes the registered %s operation through its provider contract',
  async (type, config, input) => {
    const node = createNode(type, 'action');
    node.config = { ...node.config, ...config, connectionId: 'workspace-connection' };
    expect(await apps.execute(node, input)).toBeTypeOf('object');
    expect(catalog.find((n) => n.type === type)).toBeDefined();
  },
);
it('sends Discord text without automatic mentions and rejects foreign webhook hosts', async () => {
  const node = createNode('discord.send', 'send');
  node.config.connectionId = 'connection';
  await apps.execute(node, { text: '@everyone Demo' });
  const [, init] = mock.fetch.mock.calls[0]!;
  expect(JSON.parse(init.body).allowed_mentions).toEqual({ parse: [] });
  connection.get.mockResolvedValueOnce({
    credentials: { webhook: 'https://example.com/api/webhooks/123/test' },
  });
  await expect(apps.execute(node, { text: 'Demo' })).rejects.toThrow('valid Discord');
});
it('rejects invalid calendar times', async () => {
  const calendar = createNode('calendar.create', 'event');
  calendar.config.calendarId = 'primary';
  await expect(apps.execute(calendar, { title: 'Demo', start: 'bad', end: 'bad' })).rejects.toThrow(
    'valid event',
  );
});
it('explains Slack channel membership failures', async () => {
  mock.fetch.mockResolvedValueOnce({ ok: false, error: 'not_in_channel' });
  const node = createNode('slack.send', 'send');
  node.config = { ...node.config, connectionId: 'connection', channelId: 'private-channel' };
  await expect(apps.execute(node, { text: 'Demo' })).rejects.toThrow(
    'Invite the Neural Forge bot to the selected Slack channel',
  );
});
