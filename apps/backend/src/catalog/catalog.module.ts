import { Module } from '@nestjs/common';
import { CatalogSearch } from './search.js';
import { CatalogController, PublicCatalogController } from '../workflows/catalog.controller.js';
import { AIModule } from '../ai/ai.module.js';
import { ConnectionsModule } from '../connections/connections.module.js';
@Module({
  imports: [AIModule, ConnectionsModule],
  providers: [CatalogSearch],
  controllers: [CatalogController, PublicCatalogController],
})
export class CatalogModule {}
