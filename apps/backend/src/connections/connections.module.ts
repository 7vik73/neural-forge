import { Module, forwardRef } from '@nestjs/common';
import { ExecutionModule } from '../workflows/execution.module.js';
import { ConnectionLifecycle } from './connection-lifecycle.js';
import { ConnectionsController, GoogleCallbackController } from './connections.controller.js';
import { Connections } from './connections.js';
@Module({
  imports: [forwardRef(() => ExecutionModule)],
  providers: [Connections, ConnectionLifecycle],
  controllers: [ConnectionsController, GoogleCallbackController, EmailBrowserController],
  exports: [Connections],
})
export class ConnectionsModule {}

import { EmailBrowserController } from './email-browser.controller.js';
