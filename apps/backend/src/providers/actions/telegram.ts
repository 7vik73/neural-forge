import { type Json, type JsonObject, type WorkflowNode } from '@forge/contracts';
import { Connections } from '../../connections/connections.js';
const asText = (value: Json | undefined) =>
  typeof value === 'string' ? value : value == null ? '' : JSON.stringify(value);
export class TelegramActions {
  constructor(private readonly connections: Connections) {}
  async execute(
    node: WorkflowNode,
    input: JsonObject,
    context: OperationContext,
  ): Promise<JsonObject> {
    const options = node.config;
    {
      const result = await this.connections.telegram(
        String(options.connectionId),
        'sendMessage',
        { chat_id: String(options.chatId), text: asText(input.text).slice(0, 4096) },
        context.signal,
      );
      return { id: String(result.message_id), text: result.text };
    }
  }
}

import type { OperationContext } from '../../operations/context.js';
