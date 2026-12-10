import { catalog } from '@forge/connectors';
import { type AISettings, type Json, type JsonObject, type WorkflowNode } from '@forge/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { resolveAIChoice } from '../ai/ai-choice.js';
import { WorkflowAI } from '../ai/ai.js';
import { Connections } from '../connections/connections.js';
import { WorkspaceFiles } from '../files/workspace-files.js';
import { currentWorkspace } from '../identity/access-context.js';
import { Database } from '../infrastructure/database.js';
import { GmailActions } from '../providers/actions/gmail.js';
import { TelegramActions } from '../providers/actions/telegram.js';
import { emailBatch } from '../providers/email-batch.js';
import { BuiltInOperations } from './built-in.js';
import type { OperationContext } from './context.js';
import { simulate } from './preview.js';
export { resolveAIChoice } from '../ai/ai-choice.js';
export { gmailMessage } from '../providers/gmail-message.js';
export type { OperationContext } from './context.js';
@Injectable()
export class Operations {
  readonly files: WorkspaceFiles;
  private readonly builtin: BuiltInOperations;
  private readonly gmailActions: GmailActions;
  private readonly telegramActions: TelegramActions;
  constructor(
    @Inject(Database) db: Database,
    @Inject(Connections) private readonly connections: Connections,
    @Inject(WorkflowAI) private readonly ai: WorkflowAI,
  ) {
    this.files = new WorkspaceFiles(db);
    this.builtin = new BuiltInOperations(this.files);
    this.gmailActions = new GmailActions(connections);
    this.telegramActions = new TelegramActions(connections);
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
            ? this.gmailActions.execute(node, { ...input, id }, context.signal)
            : this.connections.apps.execute(node, { ...input, id }, context.signal);
        },
        context.signal,
      );
    }
    if (context.preview && definition.effect === 'write') return simulate(node, input);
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
    if (type.startsWith('gmail.')) return this.gmailActions.execute(node, input, context.signal);
    if (type === 'telegram.send') return this.telegramActions.execute(node, input, context);
    return this.builtin.execute(node, input, context);
  }
  simulate(node: WorkflowNode, input: JsonObject) {
    return simulate(node, input);
  }
}

const asText = (value: Json | undefined) =>
  typeof value === 'string' ? value : value == null ? '' : JSON.stringify(value);
