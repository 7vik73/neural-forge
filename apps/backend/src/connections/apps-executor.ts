import type { JsonObject, WorkflowNode } from '@forge/contracts';
import { CalendarActions } from '../providers/actions/calendar.js';
import { DiscordActions } from '../providers/actions/discord.js';
import { DriveActions } from '../providers/actions/drive.js';
import { OutlookActions } from '../providers/actions/outlook.js';
import { SlackActions } from '../providers/actions/slack.js';
import { SlackClient } from '../providers/slack-client.js';
import { AppResources } from './app-resources.js';
import type { Connections } from './connections.js';
export class AppExecutors {
  private readonly client: SlackClient;
  private readonly discovery: AppResources;
  private readonly handlers: Record<
    string,
    { execute(node: WorkflowNode, input: JsonObject, signal?: AbortSignal): Promise<JsonObject> }
  >;
  constructor(connections: Connections) {
    this.client = new SlackClient(connections);
    this.discovery = new AppResources(connections, this.client);
    this.handlers = {
      drive: new DriveActions(connections),
      calendar: new CalendarActions(connections),
      slack: new SlackActions(this.client),
      discord: new DiscordActions(connections),
      outlook: new OutlookActions(connections),
    };
  }
  slack(...args: Parameters<SlackClient['slack']>) {
    return this.client.slack(...args);
  }
  resources(...args: Parameters<AppResources['resources']>) {
    return this.discovery.resources(...args);
  }
  execute(node: WorkflowNode, input: JsonObject, signal?: AbortSignal) {
    const handler = this.handlers[node.type.split('.')[0]!];
    if (!handler) throw new Error('This app action is not supported.');
    return handler.execute(node, input, signal);
  }
}
