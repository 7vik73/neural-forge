import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { WorkspaceGuard } from '../identity/auth.js';
import { Database } from '../infrastructure/database.js';
import { Operations } from '../workflows/operations.js';
@ApiTags('Workspace files')
@UseGuards(WorkspaceGuard)
@Controller('api/v1/workspaces/:workspaceId')
export class ContentController {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(Operations) private readonly operations: Operations,
  ) {}
  @Get('files') files(@Query('path') path = '') {
    return this.operations.files.list(path);
  }
  @Get('files/read') read(@Query('path') path: string) {
    return this.operations.files.read(path);
  }
}
