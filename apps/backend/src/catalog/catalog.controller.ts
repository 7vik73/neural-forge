import { catalog } from '@forge/connectors';
import { Controller, Get, Inject, Query, UseGuards } from '@nestjs/common';
import { WorkspaceGuard } from '../identity/guards/workspace-guard.js';
import { CatalogSearch } from './search.js';
@Controller('api/v1/workspaces/:workspaceId')
@UseGuards(WorkspaceGuard)
export class CatalogController {
  constructor(@Inject(CatalogSearch) private readonly search: CatalogSearch) {}
  @Get('catalog') catalog() {
    return catalog;
  }
  @Get('catalog/search') find(
    @Query('q') query = '',
    @Query('kind') kind = 'action',
    @Query('app') app?: string,
  ) {
    return this.search.find(query, kind === 'trigger' ? 'trigger' : 'action', app);
  }
}
