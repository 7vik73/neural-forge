import { Controller, Get, Inject, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { WorkspaceGuard } from '../identity/guards/workspace-guard.js';
import { Database } from '../infrastructure/database.js';
import { WorkspaceFiles } from './workspace-files.js';
@ApiTags('Workspace files')
@UseGuards(WorkspaceGuard)
@Controller('api/v1/workspaces/:workspaceId')
export class ContentController {
  constructor(@Inject(Database) db: Database) {
    this.filesService = new WorkspaceFiles(db);
  }
  private readonly filesService: WorkspaceFiles;
  @Get('files') files(@Query('path') path = '') {
    return this.filesService.list(path);
  }
  @Get('files/read') read(@Query('path') path: string) {
    return this.filesService.read(path);
  }
}
