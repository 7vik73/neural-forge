import dotenv from 'dotenv';
dotenv.config({ path: '.env' });

import { createNode } from '../packages/connectors/dist/catalog.js';
import { constant } from '../packages/contracts/dist/index.js';
import { Database, json } from '../apps/backend/dist/infrastructure/database.js';
import { accessScope } from '../apps/backend/dist/identity/scope.js';
import { WorkflowAI } from '../apps/backend/dist/ai/ai.js';
import { Connections } from '../apps/backend/dist/connections/connections.js';
import { Operations } from '../apps/backend/dist/workflows/operations.js';
import { ExecutionEngine } from '../apps/backend/dist/workflows/engine.js';

const workspaceId = 'e4c2f441-3ee6-4dce-9805-871fe8e39fee';
const ids = {
  gmail: 'df3678b3-b7cb-432c-a2fd-0f28e369abd5',
  drive: '2ce769e5-9b07-4b1e-b228-2078c7601aa3',
  calendar: '5b850e16-8273-4c9c-8691-a7a628ec0672',
  outlook: '75a3e647-e498-42cd-ad1f-0aaccd718b37',
  slack: '72697121-b84e-46e5-a620-fcff1e4bcfb3',
  telegram: 'ed2547b2-0a28-4954-8d4f-34146608dced',
  discord: 'c336387d-b005-479f-916b-20aefa9f9e56',
  gemini: 'e8bace0b-0c0e-4107-8519-bb1d2ffb7e50',
};
const ai = { provider: 'gemini', model: 'gemini-3.5-flash-lite', connectionId: ids.gemini };
const ref = (nodeId, path, format = 'none') => ({ kind: 'reference', nodeId, path, format });
const edge = (source, target, id) => ({ id, source, target, sourcePort: 'out', targetPort: 'in' });
const base = (nodes, edges) => ({
  schemaVersion: 1,
  settings: { timezone: 'Asia/Calcutta', maxItems: 1000, ai },
  nodes,
  edges,
});
const node = (type, id, config = {}, inputs = {}) => {
  const result = createNode(type, id);
  result.config = { ...result.config, ...config };
  result.inputs = { ...result.inputs, ...inputs };
  return result;
};

const db = new Database();
const gemini = new WorkflowAI(db);
const connections = new Connections(db);
const operations = new Operations(db, connections, gemini);
const engine = new ExecutionEngine(db, operations);

async function createOrGet(name, definition) {
  const existing = await db.workflow.findFirst({ where: { name, deletedAt: null } });
  if (existing) return { id: existing.id, created: false };
  const created = await db.workflow.create({
    data: { name, description: 'Safe verification workflow; outgoing writes are tested in preview.', draft: json(definition), enabled: false },
    select: { id: true },
  });
  return { id: created.id, created: true };
}

async function waitForRun(id) {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    const run = await db.run.findUnique({ where: { id }, select: { status: true, error: true } });
    if (run && ['succeeded', 'failed', 'unknown', 'cancelled'].includes(run.status)) return run;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Timed out waiting for run ${id}`);
}

await db.$connect();
await db.withWorkspace(workspaceId, async () => {
  const chats = await connections.resources(ids.telegram, 'chats');
  if (!chats.length) throw new Error('Telegram has no discovered chat. Send /start and a test message to the bot first.');
  const chatId = chats[0].id;
  const calendars = await connections.resources(ids.calendar, 'calendars');
  if (!calendars.length) throw new Error('Google Calendar has no available calendar.');
  const calendarId = calendars[0].id;

  const outlook = base(
    [
      node('trigger.manual', 'start'),
      node('outlook.search', 'search', { connectionId: ids.outlook }, { query: constant('Neural Forge Test') }),
      node('ai.summarize', 'summary', {}, { text: ref('search', 'items', 'json') }),
      node('discord.send', 'send', { connectionId: ids.discord }, { text: ref('summary', 'text') }),
    ],
    [edge('start', 'search', 'e1'), edge('search', 'summary', 'e2'), edge('summary', 'send', 'e3')],
  );
  const drive = base(
    [
      node('trigger.manual', 'start'),
      node('drive.search', 'search', { connectionId: ids.drive }, { query: constant('trashed = false') }),
      node('ai.summarize', 'summary', {}, { text: ref('search', 'items', 'json') }),
      node('telegram.send', 'send', { connectionId: ids.telegram, chatId }, { text: ref('summary', 'text') }),
    ],
    [edge('start', 'search', 'e1'), edge('search', 'summary', 'e2'), edge('summary', 'send', 'e3')],
  );
  const calendar = base(
    [
      node('trigger.manual', 'start'),
      node('calendar.list', 'list', { connectionId: ids.calendar, calendarId }),
      node('ai.summarize', 'summary', {}, { text: ref('list', 'items', 'json') }),
      node('discord.send', 'send', { connectionId: ids.discord }, { text: ref('summary', 'text') }),
    ],
    [edge('start', 'list', 'e1'), edge('list', 'summary', 'e2'), edge('summary', 'send', 'e3')],
  );
  const gmail = base(
    [
      node('trigger.manual', 'start'),
      node('gmail.search', 'search', { connectionId: ids.gmail }, { query: constant('newer_than:30d') }),
      node('ai.summarize', 'summary', {}, { text: ref('search', 'items', 'json') }),
      node('telegram.send', 'send', { connectionId: ids.telegram, chatId }, { text: ref('summary', 'text') }),
    ],
    [edge('start', 'search', 'e1'), edge('search', 'summary', 'e2'), edge('summary', 'send', 'e3')],
  );
  const definitions = [
    ['Test 2 · Outlook search to Discord', outlook],
    ['Test 3 · Drive search to Telegram', drive],
    ['Test 4 · Calendar list to Discord', calendar],
    ['Test 5 · Gmail search to Telegram', gmail],
  ];
  const results = [];
  const currentId = '07cf932b-f54b-448a-9fe7-b1c8abe84c90';
  const current = await db.workflow.findUniqueOrThrow({ where: { id: currentId } });
  const currentDefinition = current.draft;
  const currentIssues = await engine.validate(currentDefinition, true);
  if (currentIssues.length) throw new Error(`Gmail summary to Slack: ${currentIssues.map((i) => i.message).join(' ')}`);
  const currentRun = await engine.createRun(
    currentId,
    {
      id: 'preview-email',
      subject: 'Neural Forge preview test',
      from: 'preview@example.invalid',
      text: 'This is a safe preview email for the existing Gmail summary workflow.',
      connectionId: ids.gmail,
    },
    true,
    false,
  );
  const currentOutcome = await waitForRun(currentRun.id);
  results.push({ name: 'Gmail summary to Slack', id: currentId, created: false, status: currentOutcome.status, error: currentOutcome.error ?? null });
  for (const [name, definition] of definitions) {
    const created = await createOrGet(name, definition);
    const issues = await engine.validate(definition, true);
    if (issues.length) throw new Error(`${name}: ${issues.map((i) => i.message).join(' ')}`);
    const run = await engine.createRun(created.id, {}, true, false);
    const outcome = await waitForRun(run.id);
    results.push({ name, id: created.id, created: created.created, status: outcome.status, error: outcome.error ?? null });
  }
  console.log(JSON.stringify({ workspaceId, results }, null, 2));
});
await db.$disconnect();
