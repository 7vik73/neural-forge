import { Body, Controller, Inject, Param, Post, UseGuards } from '@nestjs/common';
import { Connections } from '../connections/connections.js';
import { WorkspaceGuard } from '../identity/guards/workspace-guard.js';
import { Database } from '../infrastructure/database.js';
import { TriggerSamples } from '../triggers/trigger-samples.js';
@Controller('api/v1/workspaces/:workspaceId/workflows')
@UseGuards(WorkspaceGuard)
export class SamplesController {
  private readonly samples: TriggerSamples;
  constructor(@Inject(Connections) connections: Connections, @Inject(Database) db: Database) {
    this.samples = new TriggerSamples(db, connections);
  }
  @Post(':id/sample') async sample(@Param('id') id: string, @Body() body: unknown) {
    return this.samples.sample(id, body);
  }
}
