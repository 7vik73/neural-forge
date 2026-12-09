import type { NodeDefinition } from '@forge/contracts';

export const discordOperations: NodeDefinition[] = [
  {
    type: 'discord.send',
    version: 1,
    label: 'Send a Discord message',
    description: 'Send a Discord message',
    category: 'discord',
    fields: [
      {
        key: 'connectionId',
        label: 'Connected account',
        target: 'config',
        kind: 'connection',
        required: true,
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
    connectionKind: 'discord',
    operationKind: 'action',
    app: 'discord',
  },
];
