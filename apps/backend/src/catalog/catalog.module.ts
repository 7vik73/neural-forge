import { Module } from '@nestjs/common';
import { AIModule } from '../ai/ai.module.js';
import { ConnectionsModule } from '../connections/connections.module.js';
import { AppsController } from './apps.controller.js';
import { CatalogController } from './catalog.controller.js';
import { PublicCatalogController } from './public-catalog.controller.js';
import { CatalogSearch } from './search.js';
@Module({
  imports: [AIModule, ConnectionsModule],
  providers: [CatalogSearch],
  controllers: [CatalogController, PublicCatalogController, AppsController],
})
export class CatalogModule {}
