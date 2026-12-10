import { catalog } from '@forge/connectors';
import {
  Limits,
  type AISettings,
  type Json,
  type JsonObject,
  type WorkflowNode,
} from '@forge/contracts';
import { readPath } from '@forge/workflow';
import { emailBatch } from './email-batch.js';
import { emailHtmlText } from './email-text.js';
import { Inject, Injectable } from '@nestjs/common';
import { parse as csvParse } from 'csv-parse/sync';
import { stringify as csvStringify } from 'csv-stringify/sync';
import { google } from 'googleapis';
import { WorkflowAI } from '../ai/ai.js';
import { Connections } from '../connections/connections.js';
import { currentWorkspace } from '../identity/scope.js';
import { Database, json } from '../infrastructure/database.js';
import { WorkspaceFiles } from '../infrastructure/storage.js';

export type OperationContext = {
  workspaceId: string;
  key: string;
  runId: string;
  preview: boolean;
  signal: AbortSignal;
  timezone: string;
  ai?: AISettings;
  predecessors: JsonObject[];
};
const asText = (value: Json | undefined) =>
  typeof value === 'string' ? value : value == null ? '' : JSON.stringify(value);
export function gmailMessage(message: any): JsonObject {
  const header = (name: string) =>
    message.payload?.headers?.find((h: any) => h.name.toLowerCase() === name.toLowerCase())
      ?.value ?? '';
  const decode = (part: any, mime = 'text/plain'): string =>
    part?.mimeType === mime && part.body?.data
      ? Buffer.from(part.body.data, 'base64url').toString('utf8')
      : (part?.parts ?? [])
          .map((child: any) => decode(child, mime))
          .filter(Boolean)
          .join('\n');
  return {
    id: message.id ?? '',
    subject: header('Subject'),
    from: header('From'),
    to: header('To'),
    hasAttachment: JSON.stringify(message.payload ?? {}).includes('attachmentId'),
    text:
      decode(message.payload) ||
      emailHtmlText(decode(message.payload, 'text/html')) ||
      message.snippet ||
      '',
  };
}
export function resolveAIChoice(
  root: AISettings | undefined,
  options: JsonObject,
): AISettings | undefined {
  if (options.provider && !['gemini', 'ollama'].includes(String(options.provider)))
    throw new Error('Choose Gemini or Ollama as the AI provider.');
  if (!root && !options.provider && !options.model && !options.connectionId) return undefined;
  return {
    provider: (options.provider
      ? String(options.provider)
      : (root?.provider ?? 'gemini')) as AISettings['provider'],
    model: options.model ? String(options.model) : root?.model,
    connectionId: options.connectionId ? String(options.connectionId) : root?.connectionId,
  };
}
@Injectable()
export class Operations {
  readonly files: WorkspaceFiles;
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(Connections) private readonly connections: Connections,
    @Inject(WorkflowAI) private readonly ai: WorkflowAI,
  ) {
    this.files = new WorkspaceFiles(db);
  }
  async validateAI(choice: AISettings | undefined, options: JsonObject = {}) {
    return this.ai.validateChoice(resolveAIChoice(choice, options));
  }
  async validateNode(node: WorkflowNode, choice: AISettings | undefined, preview = false) {
    if (node.type.startsWith('ai.')) await this.validateAI(choice, node.config);
    await this.connections.assertNode(node, preview);
  }
  async execute(
    node: WorkflowNode,
    input: JsonObject,
    context: OperationContext,
  ): Promise<JsonObject> {
    if (context.workspaceId !== currentWorkspace())
      throw new Error('Execution workspace does not match.');
    const { config: options, type } = node;
    const definition = catalog.find((n) => n.type === type)!;
    await this.connections.assertNode(node, context.preview);
    if (type.startsWith('trigger.')) return input;
    if (['gmail.read', 'outlook.read', 'gmail.label'].includes(type)) {
      return emailBatch(
        input,
        async (id) => {
          if (context.preview && definition.effect === 'write')
            return { id, simulated: true, notice: 'Test only. No labels were changed.' };
          return type.startsWith('gmail.')
            ? this.gmail(node, { ...input, id }, context.signal)
            : this.connections.apps.execute(node, { ...input, id }, context.signal);
        },
        context.signal,
      );
    }
    if (context.preview && definition.effect === 'write') return this.simulate(node, input);
    if (type.startsWith('ai.'))
      return this.ai.process(
        type.slice(3),
        asText(input.text),
        options,
        context.signal,
        resolveAIChoice(context.ai, options),
      );
    if (/^(drive|calendar|slack|discord|outlook)\./.test(type))
      return this.connections.apps.execute(node, input, context.signal);
    switch (type) {
      case 'logic.condition': {
        const value = input.value;
        const compare = input.compare;
        const operator = options.operator;
        const passed =
          operator === 'exists'
            ? value !== null && value !== '' && value !== undefined
            : operator === 'contains'
              ? asText(value).includes(asText(compare))
              : operator === 'greater'
                ? Number(value) > Number(compare)
                : asText(value) === asText(compare);
        return { _branch: passed ? 'true' : 'false', value: value ?? null };
      }
      case 'logic.split':
        return { data: Object.keys(input).length ? input : (context.predecessors[0] ?? {}) };
      case 'logic.join':
        return { items: context.predecessors };
      case 'data.map':
        return { data: input.data ?? input };
      case 'data.filter': {
        if (!Array.isArray(input.items)) throw new Error('Choose a list of items to filter.');
        return {
          items: input.items.filter(
            (item) => asText(readPath(item, String(options.field))) === asText(input.value),
          ),
        };
      }
      case 'data.json.parse':
        return { data: JSON.parse(asText(input.text)) };
      case 'data.json.create':
        return { text: JSON.stringify(input.data ?? null, null, 2) };
      case 'data.csv.parse': {
        const items = csvParse(asText(input.text), {
          columns: true,
          skip_empty_lines: true,
          max_record_size: 1_048_576,
        }) as JsonObject[];
        if (items.length > Limits.items)
          throw new Error('CSV has more than 1,000 rows. Split it into smaller files.');
        return { items };
      }
      case 'data.csv.create': {
        if (!Array.isArray(input.items)) throw new Error('Choose a list of rows.');
        return {
          text: csvStringify(
            input.items.map((i) => (typeof i === 'object' && i !== null ? i : { value: i })),
            { header: true },
          ),
        };
      }
      case 'data.text': {
        const text = asText(input.text);
        return {
          text:
            options.operation === 'upper'
              ? text.toUpperCase()
              : options.operation === 'lower'
                ? text.toLowerCase()
                : text.trim(),
        };
      }
      case 'data.date': {
        const date = new Date(asText(input.value));
        if (Number.isNaN(date.valueOf())) throw new Error('Choose a valid date.');
        return {
          text: new Intl.DateTimeFormat('en-GB', {
            timeZone: context.timezone,
            dateStyle: 'medium',
            timeStyle: 'short',
          }).format(date),
        };
      }
      case 'files.list':
        return { items: await this.files.list(asText(input.path)) };
      case 'files.read':
        return this.files.read(asText(input.path));
      case 'files.create':
        return this.files.write(asText(input.path), asText(input.text), true);
      case 'files.update':
        return this.files.write(asText(input.path), asText(input.text), false);
      case 'telegram.send': {
        const result = await this.connections.telegram(
          String(options.connectionId),
          'sendMessage',
          { chat_id: String(options.chatId), text: asText(input.text).slice(0, 4096) },
          context.signal,
        );
        return { id: String(result.message_id), text: result.text };
      }
    }
    if (type.startsWith('gmail.')) return this.gmail(node, input, context.signal);
    throw new Error('This operation is unavailable.');
  }
  simulate(node: WorkflowNode, input: JsonObject): JsonObject {
    const meta: JsonObject = { simulated: true, notice: 'Preview only — no changes were made.' };
    if (node.type.startsWith('files.')) return { ...meta, path: input.path ?? 'example.txt' };
    return { ...meta, id: 'preview-message', text: input.text ?? '' };
  }
  private async gmail(
    node: WorkflowNode,
    input: JsonObject,
    signal?: AbortSignal,
  ): Promise<JsonObject> {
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
