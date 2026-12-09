import { Module } from '@nestjs/common';
import { InfrastructureModule } from './infrastructure/infrastructure.module.js';
import { IdentityModule } from './identity/identity.module.js';
import { ConnectionsModule } from './connections/connections.module.js';
import { AIModule } from './ai/ai.module.js';
import { ExecutionModule } from './workflows/execution.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { OperationsModule } from './http/operations.module.js';
@Module({
  imports: [
    InfrastructureModule,
    IdentityModule,
    ConnectionsModule,
    AIModule,
    ExecutionModule,
    CatalogModule,
    OperationsModule,
  ],
})
export class AppModule {}
