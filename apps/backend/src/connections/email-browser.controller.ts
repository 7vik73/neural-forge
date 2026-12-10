import { Controller, Get, Inject, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { WorkspaceGuard } from '../identity/guards/workspace-guard.js';
import { WorkspacePermission } from '../identity/guards/workspace-permission.js';
import { Connections } from './connections.js';
@ApiTags('Connections')
@UseGuards(WorkspaceGuard)
@Controller('api/v1/workspaces/:workspaceId/connections')
export class EmailBrowserController {
  constructor(@Inject(Connections) private readonly connections: Connections) {}
  @Get(':id/emails') @WorkspacePermission('editor') emails(
    @Param('id') id: string,
    @Query() query: unknown,
  ) {
    const data = z
      .object({
        provider: z.enum(['gmail', 'outlook']),
        search: z.string().max(500).default(''),
        cursor: z.string().max(20000).default(''),
        all: z.enum(['true', 'false']).default('false'),
      })
      .parse(query);
    return this.connections.mailbox.browse(
      data.provider,
      id,
      data.search,
      data.cursor,
      data.all === 'true',
    );
  }
}
