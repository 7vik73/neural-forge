import { Module, forwardRef } from '@nestjs/common';
import { Connections } from './connections.js';
import { ConnectionLifecycle } from './connection-lifecycle.js';
import { ConnectionsController, GoogleCallbackController } from './connections.controller.js';
import { ExecutionModule } from '../workflows/execution.module.js';
@Module({
  imports: [forwardRef(() => ExecutionModule)],
  providers: [Connections, ConnectionLifecycle],
  controllers: [ConnectionsController, GoogleCallbackController],
  exports: [Connections],
})
export class ConnectionsModule {}
