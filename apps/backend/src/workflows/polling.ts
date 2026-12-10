import { config } from '../config.js';
import { currentWorkspace } from '../identity/scope.js';
import { WorkflowSchema, type JsonObject, type WorkflowNode } from '@forge/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { google } from 'googleapis';
import { Connections } from '../connections/connections.js';
import { Database, json } from '../infrastructure/database.js';
import { redact } from '../infrastructure/security.js';
import { ExecutionEngine, lockRun } from './engine.js';
import { gmailQuery, matchesEmail, selectedGmailAccounts } from './email-trigger.js';
import { Operations, gmailMessage } from './operations.js';

import { initialOutlookCheckpoint, readOutlookPage } from './outlook-trigger.js';

type Incoming = { key: string; input: JsonObject };
@Injectable()
export class Polling {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(Connections) private readonly connections: Connections,
    @Inject(Operations) private readonly operations: Operations,
    @Inject(ExecutionEngine) private readonly engine: ExecutionEngine,
  ) {}
  async tick() {
    const workflows = await this.db.workflow.findMany({
      where: { enabled: true, deletedAt: null, publishedId: { not: null } },
      include: { checkpoints: true },
    });
    const telegram = new Map<
      string,
      { workflowId: string; versionId: string; initialized: boolean }[]
    >();
    for (const workflow of workflows) {
      const version = await this.db.workflowVersion.findUnique({
        where: { id: workflow.publishedId! },
      });
      if (!version) continue;
      const trigger = WorkflowSchema.parse(version.definition).nodes.find((n) =>
        n.type.startsWith('trigger.'),
      )!;
      if (trigger.type !== 'trigger.telegram') continue;
      const connectionId = String(trigger.config.connectionId);
      const group = telegram.get(connectionId) ?? [];
      group.push({
        workflowId: workflow.id,
        versionId: version.id,
        initialized:
          (workflow.checkpoints[0]?.value as JsonObject | undefined)?.initialized === true,
      });
      telegram.set(connectionId, group);
    }
    for (const [connectionId, group] of telegram) {
      try {
        await this.telegramInbox(connectionId, group);
      } catch (error) {
        for (const item of group) {
          const before = (
            await this.db.checkpoint.findUnique({ where: { workflowId: item.workflowId } })
          )?.value as JsonObject | undefined;
          await this.db.checkpoint.upsert({
            where: { workflowId: item.workflowId },
            create: {
              workflowId: item.workflowId,
              value: { error: redact((error as Error).message) },
            },
            update: { value: json({ ...before, error: redact((error as Error).message) }) },
          });
        }
      }
    }
    for (const workflow of workflows) {
      const version = await this.db.workflowVersion.findUnique({
        where: { id: workflow.publishedId! },
      });
      if (!version) continue;
      const trigger = WorkflowSchema.parse(version.definition).nodes.find((n) =>
        n.type.startsWith('trigger.'),
      )!;
      if (
        ![
          'trigger.file',
          'trigger.gmail',
          'trigger.calendar',
          'trigger.slack',
          'trigger.outlook',
        ].includes(trigger.type)
      )
        continue;
      if (trigger.type === 'trigger.outlook') {
        await this.outlookWorkflow(workflow.id, version.id, trigger);
        continue;
      }
      if (trigger.type === 'trigger.gmail') {
        await this.gmailWorkflow(workflow.id, version.id, trigger);
        continue;
      }
      const checkpoint = workflow.checkpoints[0];
      const before = checkpoint?.value as JsonObject | undefined;
      try {
        const result = await this.read(trigger, before);
        await this.db.$transaction(
          async (tx) => {
            await lockRun(tx, workflow.id);
            const current = await tx.workflow.findUniqueOrThrow({ where: { id: workflow.id } });
            if (!current.enabled || current.publishedId !== version.id) return;
            const latest = await tx.checkpoint.findUnique({ where: { workflowId: workflow.id } });
            if ((latest?.updatedAt.getTime() ?? null) !== (checkpoint?.updatedAt.getTime() ?? null))
              return;
            for (const incoming of result.events)
              await this.engine.createRun(
                workflow.id,
                incoming.input,
                false,
                true,
                `${workflow.id}-${version.id}-${incoming.key}`,
                tx,
              );
            await tx.checkpoint.upsert({
              where: { workflowId: workflow.id },
              create: {
                workflowId: workflow.id,
                value: json({ ...result.checkpoint, lastCheckedAt: new Date().toISOString() }),
              },
              update: {
                value: json({ ...result.checkpoint, lastCheckedAt: new Date().toISOString() }),
              },
            });
          },
          { timeout: 20_000 },
        );
      } catch (error) {
        const message = redact((error as Error).message);
        await this.db.checkpoint
          .upsert({
            where: { workflowId: workflow.id },
            create: { workflowId: workflow.id, value: { error: message } },
            update: { value: json({ ...before, error: message }) },
          })
          .catch(() => {});
      }
    }
  }
  private async outlookWorkflow(workflowId: string, versionId: string, trigger: WorkflowNode) {
    const connectionId = String(trigger.config.connectionId);
    let before: JsonObject | undefined;
    try {
      before = await this.db.$transaction(async (tx) => {
        await lockRun(tx, workflowId);
        const current = await tx.workflow.findUniqueOrThrow({ where: { id: workflowId } });
        if (!current.enabled || current.deletedAt || current.publishedId !== versionId)
          return undefined;
        const existing = await tx.checkpoint.findUnique({ where: { workflowId } });
        const value = (existing?.value || {}) as JsonObject;
        const accounts = (value.accounts || {}) as Record<string, JsonObject>;
        if (accounts[connectionId]) return accounts[connectionId];
        const state = value.delta ? value : initialOutlookCheckpoint(trigger);
        await tx.checkpoint.upsert({
          where: { workflowId },
          create: { workflowId, value: json({ accounts: { ...accounts, [connectionId]: state } }) },
          update: { value: json({ accounts: { ...accounts, [connectionId]: state } }) },
        });
        return state;
      });
      if (!before) return;
      const result = await readOutlookPage(this.connections, trigger, before);
      await this.db.$transaction(
        async (tx) => {
          await lockRun(tx, workflowId);
          const current = await tx.workflow.findUniqueOrThrow({ where: { id: workflowId } });
          if (!current.enabled || current.deletedAt || current.publishedId !== versionId) return;
          const latest = await tx.checkpoint.findUnique({ where: { workflowId } });
          const accounts = ((latest?.value as JsonObject)?.accounts || {}) as Record<
            string,
            JsonObject
          >;
          if (JSON.stringify(accounts[connectionId]) !== JSON.stringify(before)) return;
          for (const incoming of result.events) {
            await tx.triggerEvent.upsert({
              where: {
                workflowId_sourceId_eventId: {
                  workflowId,
                  sourceId: connectionId,
                  eventId: incoming.key,
                },
              },
              create: {
                workflowId,
                sourceId: connectionId,
                eventId: incoming.key,
                input: json(incoming.input),
              },
              update: {},
            });
          }
          await tx.checkpoint.update({
            where: { workflowId },
            data: { value: json({ accounts: { ...accounts, [connectionId]: result.checkpoint } }) },
          });
        },
        { timeout: 20_000 },
      );
    } catch (error) {
      await this.db.$transaction(async (tx) => {
        await lockRun(tx, workflowId);
        const current = await tx.workflow.findUniqueOrThrow({ where: { id: workflowId } });
        if (!current.enabled || current.deletedAt || current.publishedId !== versionId) return;
        const latest = await tx.checkpoint.findUnique({ where: { workflowId } });
        const accounts = ((latest?.value as JsonObject)?.accounts || {}) as Record<
          string,
          JsonObject
        >;
        if (before && JSON.stringify(accounts[connectionId]) !== JSON.stringify(before)) return;
        await tx.checkpoint.upsert({
          where: { workflowId },
          create: {
            workflowId,
            value: json({
              accounts: {
                [connectionId]: { ...(before || {}), error: redact((error as Error).message) },
              },
            }),
          },
          update: {
            value: json({
              accounts: {
                ...accounts,
                [connectionId]: {
                  ...accounts[connectionId],
                  error: redact((error as Error).message),
                },
              },
            }),
          },
        });
      });
    }
    await this.admitEmail(workflowId, versionId, trigger, [connectionId], 'outlook');
  }
  // Each inbox progresses independently. A revoked Gmail account never blocks healthy inboxes.
  private async gmailWorkflow(workflowId: string, versionId: string, trigger: WorkflowNode) {
    for (const connectionId of selectedGmailAccounts(trigger)) {
      const checkpoint = await this.db.checkpoint.findUnique({ where: { workflowId } });
      const stored = (checkpoint?.value ?? {}) as JsonObject;
      const accounts = (stored.accounts ?? {}) as Record<string, JsonObject>;
      const before = accounts[connectionId];
      const node = {
        ...trigger,
        config: { ...trigger.config, connectionId, query: gmailQuery(trigger.config) },
      };
      try {
        const result = await this.read(node, before);
        await this.db.$transaction(
          async (tx) => {
            await lockRun(tx, workflowId);
            const current = await tx.workflow.findUniqueOrThrow({ where: { id: workflowId } });
            if (!current.enabled || current.deletedAt || current.publishedId !== versionId) return;
            const latest = await tx.checkpoint.findUnique({ where: { workflowId } });
            const values = ((latest?.value as JsonObject)?.accounts ?? {}) as Record<
              string,
              JsonObject
            >;
            if (JSON.stringify(values[connectionId]) !== JSON.stringify(before)) return;
            for (const incoming of result.events) {
              if (!matchesEmail(incoming.input, trigger.config)) continue;
              const already = await tx.triggerEvent.findUnique({
                where: {
                  workflowId_sourceId_eventId: {
                    workflowId,
                    sourceId: connectionId,
                    eventId: incoming.key,
                  },
                },
              });
              if (already) continue;
              await tx.triggerEvent.create({
                data: {
                  workflowId,
                  sourceId: connectionId,
                  eventId: incoming.key,
                  input: json({
                    ...incoming.input,
                    connectionId,
                    account: String(result.checkpoint.account || connectionId),
                  }),
                },
              });
            }
            const value = json({
              accounts: {
                ...values,
                [connectionId]: { ...result.checkpoint, lastCheckedAt: new Date().toISOString() },
              },
            });
            await tx.checkpoint.upsert({
              where: { workflowId },
              create: { workflowId, value },
              update: { value },
            });
          },
          { timeout: 20_000 },
        );
      } catch (error) {
        await this.db
          .$transaction(async (tx) => {
            await lockRun(tx, workflowId);
            const current = await tx.workflow.findUniqueOrThrow({ where: { id: workflowId } });
            if (!current.enabled || current.deletedAt || current.publishedId !== versionId) return;
            const latest = await tx.checkpoint.findUnique({ where: { workflowId } });
            const values = ((latest?.value as JsonObject)?.accounts ?? {}) as Record<
              string,
              JsonObject
            >;
            const value = json({
              accounts: {
                ...values,
                [connectionId]: {
                  ...values[connectionId],
                  error: redact((error as Error).message),
                  lastAttemptAt: new Date().toISOString(),
                },
              },
            });
            await tx.checkpoint.upsert({
              where: { workflowId },
              create: { workflowId, value },
              update: { value },
            });
          })
          .catch(() => {});
      }
    }
    await this.admitEmail(workflowId, versionId, trigger, selectedGmailAccounts(trigger), 'gmail');
  }
  private async admitEmail(
    workflowId: string,
    versionId: string,
    trigger: WorkflowNode,
    sourceIds: string[],
    provider: string,
  ) {
    await this.db.$transaction(
      async (tx) => {
        await lockRun(tx, workflowId);
        const current = await tx.workflow.findUniqueOrThrow({ where: { id: workflowId } });
        if (!current.enabled || current.deletedAt || current.publishedId !== versionId) return;
        await lockRun(tx, `run-admission:${currentWorkspace()}`);
        const active = await tx.run.count({
          where: { status: { in: ['queued', 'running', 'waiting'] } },
        });
        const slots = Math.min(20, Math.max(0, config.maxActiveRuns - active));
        if (!slots) return;
        const events = await tx.triggerEvent.findMany({
          where: { workflowId, admitted: false, sourceId: { in: sourceIds } },
          orderBy: { createdAt: 'asc' },
          take: slots,
        });
        for (const event of events) {
          await this.engine.createRun(
            workflowId,
            event.input as JsonObject,
            false,
            true,
            `${provider}-${workflowId}-${event.sourceId}-${event.eventId}`,
            tx,
          );
          await tx.triggerEvent.update({
            where: { id: event.id },
            data: { admitted: true, input: json({}) },
          });
        }
      },
      { timeout: 20_000 },
    );
  }
  private async telegramInbox(
    connectionId: string,
    subscribers: { workflowId: string; versionId: string; initialized: boolean }[],
  ) {
    const id = `telegram-${connectionId}`;
    const previous = await this.db.sourceCheckpoint.findUnique({ where: { id } });
    const baseline = !previous || !subscribers.some((s) => s.initialized);
    const before = previous?.value as JsonObject | undefined;
    const { identity, result: updates } = await this.connections.telegramSnapshot(
      connectionId,
      'getUpdates',
      {
        timeout: 0,
        limit: 100,
        offset: baseline ? -1 : Number(before?.offset ?? 0),
      },
    );
    let offset = Number(before?.offset ?? 0);
    for (const update of updates) offset = Math.max(offset, update.update_id + 1);
    await this.db.$transaction(
      async (tx) => {
        await lockRun(tx, id);
        const connection = await tx.connection.findUnique({ where: { id: connectionId } });
        if (connection?.secret !== identity) return;
        const latest = await tx.sourceCheckpoint.findUnique({ where: { id } });
        if ((latest?.revision ?? -1) !== (previous?.revision ?? -1)) return;
        for (const subscriber of subscribers) {
          await lockRun(tx, subscriber.workflowId);
          const workflow = await tx.workflow.findUniqueOrThrow({
            where: { id: subscriber.workflowId },
          });
          if (!workflow.enabled || workflow.publishedId !== subscriber.versionId) continue;
          if (!baseline && subscriber.initialized)
            for (const update of updates)
              if (update.message?.text)
                await this.engine.createRun(
                  workflow.id,
                  { text: update.message.text, chatId: String(update.message.chat.id) },
                  false,
                  true,
                  `${workflow.id}-${subscriber.versionId}-${update.update_id}`,
                  tx,
                );
          await tx.checkpoint.upsert({
            where: { workflowId: workflow.id },
            create: {
              workflowId: workflow.id,
              value: { initialized: true, lastCheckedAt: new Date().toISOString() },
            },
            update: { value: { initialized: true, lastCheckedAt: new Date().toISOString() } },
          });
        }
        await tx.sourceCheckpoint.upsert({
          where: { id },
          create: { id, value: { offset } },
          update: { value: { offset }, revision: { increment: 1 } },
        });
      },
      { timeout: 30_000 },
    );
  }
  private async read(
    node: WorkflowNode,
    previous?: JsonObject,
  ): Promise<{ events: Incoming[]; checkpoint: JsonObject }> {
    const initialized = previous?.initialized === true;
    const events: Incoming[] = [];
    const now = new Date().toISOString();
    switch (node.type) {
      case 'trigger.file': {
        const files = await this.operations.files.list(String(node.config.folder ?? ''));
        const seen = new Set((previous?.seen ?? []) as string[]);
        if (initialized)
          for (const file of files)
            if (!seen.has(file.path))
              events.push({ key: file.path, input: await this.operations.files.read(file.path) });
        return { events, checkpoint: { initialized: true, seen: files.map((f) => f.path) } };
      }
      case 'trigger.telegram': {
        const updates = await this.connections.telegram(
          String(node.config.connectionId),
          'getUpdates',
          {
            timeout: 0,
            limit: 100,
            ...(initialized ? { offset: Number(previous?.offset ?? 0) } : { offset: -1 }),
          },
        );
        let offset = Number(previous?.offset ?? 0);
        for (const update of updates) {
          offset = Math.max(offset, update.update_id + 1);
          if (initialized && update.message?.text)
            events.push({
              key: String(update.update_id),
              input: { text: update.message.text, chatId: String(update.message.chat.id) },
            });
        }
        return { events, checkpoint: { initialized: true, offset } };
      }
      case 'trigger.slack': {
        const channel = String(node.config.channelId),
          last = String(previous?.last ?? '0');
        let cursor: string | undefined,
          latest = last,
          count = 0;
        do {
          const result = await this.connections.apps.slack(
            String(node.config.connectionId),
            'conversations.history',
            {
              channel,
              limit: initialized ? 100 : 1,
              ...(initialized ? { oldest: last, inclusive: false } : {}),
              ...(cursor ? { cursor } : {}),
            },
          );
          for (const m of result.messages ?? []) {
            if (String(m.ts) > latest) latest = String(m.ts);
            if (initialized && m.type === 'message' && !m.subtype)
              events.push({
                key: `${channel}-${m.ts}`,
                input: { id: m.ts, text: m.text ?? '', channelId: channel },
              });
            count++;
          }
          cursor = initialized ? result.response_metadata?.next_cursor : undefined;
          if (count > 1000)
            throw new Error(
              'More than 1,000 Slack messages are pending. Narrow the channel selection.',
            );
        } while (cursor);
        events.sort((a, b) => a.key.localeCompare(b.key));
        return { events, checkpoint: { initialized: true, last: latest } };
      }
      case 'trigger.calendar': {
        const calendar = google.calendar({
          version: 'v3',
          auth: await this.connections.google(String(node.config.connectionId), 'calendar'),
        });
        let pageToken: string | undefined,
          syncToken = String(previous?.syncToken ?? ''),
          count = 0;
        const baseline = String(previous?.baseline ?? new Date().toISOString());
        do {
          const response = await calendar.events.list(
            {
              calendarId: String(node.config.calendarId),
              maxResults: 250,
              ...(initialized && syncToken ? { syncToken } : {}),
              ...(pageToken ? { pageToken } : {}),
            },
            { retry: false, timeout: 30000 },
          );
          for (const e of response.data.items ?? []) {
            count++;
            if (
              initialized &&
              e.id &&
              e.status !== 'cancelled' &&
              String(e.created ?? '') > baseline
            )
              events.push({
                key: e.id,
                input: {
                  id: e.id,
                  title: e.summary ?? '',
                  start: e.start?.dateTime ?? e.start?.date ?? '',
                  end: e.end?.dateTime ?? e.end?.date ?? '',
                },
              });
          }
          pageToken = response.data.nextPageToken ?? undefined;
          if (response.data.nextSyncToken) syncToken = response.data.nextSyncToken;
          if (count > 1000)
            throw new Error(
              'More than 1,000 calendar changes are pending. Choose a smaller calendar.',
            );
        } while (pageToken);
        return { events, checkpoint: { initialized: true, syncToken, baseline } };
      }
      case 'trigger.outlook':
        return readOutlookPage(this.connections, node, previous || initialOutlookCheckpoint(node));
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
      default:
        return { events, checkpoint: { initialized: true } };
    }
  }
}
