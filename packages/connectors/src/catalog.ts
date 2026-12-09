import type { NodeDefinition, WorkflowNode } from '@forge/contracts';
import { coreOperations } from './integrations/core.js';
import { filesOperations } from './integrations/files.js';
import { gmailOperations } from './integrations/gmail.js';
import { telegramOperations } from './integrations/telegram.js';
import { logicOperations } from './integrations/logic.js';
import { dataOperations } from './integrations/data.js';
import { aiOperations } from './integrations/ai.js';
import { driveOperations } from './integrations/drive.js';
import { calendarOperations } from './integrations/calendar.js';
import { slackOperations } from './integrations/slack.js';
import { discordOperations } from './integrations/discord.js';
import { outlookOperations } from './integrations/outlook.js';

export const catalog: NodeDefinition[] = [
  ...coreOperations,
  ...filesOperations,
  ...gmailOperations,
  ...telegramOperations,
  ...logicOperations,
  ...dataOperations,
  ...aiOperations,
  ...driveOperations,
  ...calendarOperations,
  ...slackOperations,
  ...discordOperations,
  ...outlookOperations,
];

export function createNode(type: string, id: string): WorkflowNode {
  const definition = catalog.find((d) => d.type === type);
  if (!definition)
    throw new Error('This operation is unavailable. Choose a supported trigger or action.');
  return {
    id,
    type,
    version: 1,
    label: definition.label,
    inputs: {},
    config: Object.fromEntries(
      definition.fields
        .filter((f) => f.target === 'config' && f.default !== undefined)
        .map((f) => [f.key, structuredClone(f.default!)]),
    ),
  };
}
