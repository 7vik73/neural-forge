import { Module, forwardRef } from '@nestjs/common';
import { ExecutionEngine } from './engine.js';
import { Operations } from './operations.js';
import { Polling } from './polling.js';
import { Runtime } from './runtime.js';
import { WorkflowsController } from './workflows.controller.js';
import { RunsController } from './runs.controller.js';
import { WebhookController } from './webhook.controller.js';
import { SamplesController } from './samples.controller.js';
import { AIModule } from '../ai/ai.module.js';
import { ConnectionsModule } from '../connections/connections.module.js';
import { IdentityModule } from '../identity/identity.module.js';
@Module({
  imports: [AIModule, forwardRef(() => ConnectionsModule), forwardRef(() => IdentityModule)],
  providers: [ExecutionEngine, Operations, Polling, Runtime],
  controllers: [WorkflowsController, RunsController, WebhookController, SamplesController],
  exports: [ExecutionEngine, Operations, Polling, Runtime],
})
export class ExecutionModule {}
