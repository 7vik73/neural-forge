import type { JsonObject, WorkflowNode } from '@forge/contracts';
import type { Connections } from '../connections/connections.js';
import type { Operations } from '../operations/operations.js';
import { CalendarReader } from './readers/calendar.js';
import { FileReader } from './readers/file.js';
import { GmailReader } from './readers/gmail.js';
import { OutlookReader } from './readers/outlook.js';
import { SlackReader } from './readers/slack.js';
import { TelegramReader } from './readers/telegram.js';
import type { Incoming } from './types.js';
export class TriggerReader {
  private readonly readers: Record<
    string,
    {
      read(
        node: WorkflowNode,
        previous?: JsonObject,
      ): Promise<{ events: Incoming[]; checkpoint: JsonObject }>;
    }
  >;
  constructor(connections: Connections, operations: Operations) {
    this.readers = {
      'trigger.file': new FileReader(operations),
      'trigger.telegram': new TelegramReader(connections),
      'trigger.slack': new SlackReader(connections),
      'trigger.calendar': new CalendarReader(connections),
      'trigger.outlook': new OutlookReader(connections),
      'trigger.gmail': new GmailReader(connections),
    };
  }
  read(
    node: WorkflowNode,
    previous?: JsonObject,
  ): Promise<{ events: Incoming[]; checkpoint: JsonObject }> {
    const reader = this.readers[node.type];
    return reader
      ? reader.read(node, previous)
      : Promise.resolve({ events: [], checkpoint: { initialized: true } });
  }
}
