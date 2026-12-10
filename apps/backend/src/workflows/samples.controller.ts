import { Body, Controller, Inject, Param, Post, UseGuards } from '@nestjs/common';
import { WorkflowSchema } from '@forge/contracts';
import { google } from 'googleapis';
import { z } from 'zod';
import { WorkspaceGuard } from '../identity/auth.js';
import { Connections } from '../connections/connections.js';
import { Database } from '../infrastructure/database.js';
import { gmailQuery, matchesEmail, selectedGmailAccounts } from './email-trigger.js';
import { gmailMessage } from './operations.js';

@Controller('api/v1/workspaces/:workspaceId/workflows')
@UseGuards(WorkspaceGuard)
export class SamplesController {
  constructor(
    @Inject(Connections) private readonly connections: Connections,
    @Inject(Database) private readonly db: Database,
  ) {}
  @Post(':id/sample') async sample(@Param('id') id: string, @Body() body: unknown) {
    await this.db.workflow.findUniqueOrThrow({ where: { id } });
    const { definition } = z.object({ definition: WorkflowSchema }).parse(body);
    const trigger = definition.nodes.find((n) => n.type.startsWith('trigger.'));
    if (trigger?.type === 'trigger.outlook') {
      const connectionId = String(trigger.config.connectionId || '');
      const list = await this.connections.mailbox.browse('outlook', connectionId, '');
      const samples = [];
      for (const item of list.items.slice(0, 5))
        samples.push(
          await this.connections.apps.execute(
            { ...trigger, type: 'outlook.read' },
            { id: item.id },
          ),
        );
      return {
        samples,
        errors: [],
        notice: 'Read-only sample. No messages sent and no live checkpoints changed.',
      };
    }
    if (trigger?.type !== 'trigger.gmail')
      throw new Error(
        'Sample fetching is available for Gmail. Use manual sample input for this trigger.',
      );
    const samples = [];
    const errors = [];
    for (const connectionId of selectedGmailAccounts(trigger)) {
      try {
        const auth = await this.connections.google(connectionId, 'gmail'),
          gmail = google.gmail({ version: 'v1', auth }),
          options = { retry: false, timeout: 30_000 };
        const list = await gmail.users.messages.list(
          { userId: 'me', q: gmailQuery(trigger.config), maxResults: 5 },
          options,
        );
        const profile = await gmail.users.getProfile({ userId: 'me' }, options);
        for (const message of list.data.messages || []) {
          const input = {
            ...gmailMessage(
              (
                await gmail.users.messages.get(
                  { userId: 'me', id: message.id!, format: 'full' },
                  options,
                )
              ).data,
            ),
            connectionId,
            account: profile.data.emailAddress || connectionId,
          };
          if (matchesEmail(input, trigger.config)) samples.push(input);
        }
      } catch (error) {
        errors.push({ connectionId, message: (error as Error).message });
      }
    }
    return {
      samples,
      errors,
      notice: 'Read-only sample. No messages sent and no live checkpoints changed.',
    };
  }
}
