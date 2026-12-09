import type { NodeDefinition } from '@forge/contracts';

export const telegramOperations: NodeDefinition[] = [
  {
    type: 'trigger.telegram',
    version: 1,
    label: 'When a Telegram message arrives',
    description: 'When a Telegram message arrives',
    category: 'trigger',
    fields: [
      {
        key: 'connectionId',
        label: 'Connected account',
        target: 'config',
        kind: 'connection',
        required: true,
      },
    ],
    outputs: ['text', 'chatId'],
    effect: 'read',
    retrySafe: true,
    connectionKind: 'telegram',
    operationKind: 'trigger',
    app: 'telegram',
  },
  {
    type: 'telegram.send',
    version: 1,
    label: 'Send a Telegram message',
    description: 'Send a Telegram message',
    category: 'telegram',
    fields: [
      {
        key: 'connectionId',
        label: 'Connected account',
        target: 'config',
        kind: 'connection',
        required: true,
      },
      {
        key: 'chatId',
        label: 'Destination chat',
        required: true,
        target: 'config',
        kind: 'text',
      },
      {
        key: 'text',
        label: 'Message',
        target: 'inputs',
        kind: 'textarea',
        required: true,
      },
    ],
    outputs: ['id', 'text'],
    effect: 'write',
    retrySafe: false,
    connectionKind: 'telegram',
    operationKind: 'action',
    app: 'telegram',
  },
];
