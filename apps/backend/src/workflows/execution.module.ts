import { Module, forwardRef } from '@nestjs/common';
import { AIModule } from '../ai/ai.module.js';
import { ConnectionsModule } from '../connections/connections.module.js';
import { ExecutionEngine } from '../execution/engine.js';
import { RunsController } from '../execution/runs.controller.js';
import { IdentityModule } from '../identity/identity.module.js';
import { Runtime } from '../jobs/runtime.js';
import { Operations } from '../operations/operations.js';
import { Polling } from '../triggers/polling.js';
import { SamplesController } from './samples.controller.js';
import { WebhookController } from './webhook.controller.js';
import { WorkflowsController } from './workflows.controller.js';
@Module({
  imports: [AIModule, forwardRef(() => ConnectionsModule), forwardRef(() => IdentityModule)],
  providers: [ExecutionEngine, Operations, Polling, Runtime],
  controllers: [WorkflowsController, RunsController, WebhookController, SamplesController],
  exports: [ExecutionEngine, Operations, Polling, Runtime],
})
export class ExecutionModule {}
