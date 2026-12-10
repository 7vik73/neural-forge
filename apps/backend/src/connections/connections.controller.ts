import { ConnectionKindSchema } from '@forge/contracts';
import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { AuthGuard, WorkspaceGuard, WorkspacePermission } from '../identity/auth.js';
import { Database } from '../infrastructure/database.js';
import { ConnectionLifecycle } from './connection-lifecycle.js';
import { Connections } from './connections.js';
@ApiTags('Connections')
@UseGuards(WorkspaceGuard)
@Controller('api/v1/workspaces/:workspaceId/connections')
export class ConnectionsController {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(Connections) private readonly connections: Connections,
    @Inject(ConnectionLifecycle) private readonly lifecycle: ConnectionLifecycle,
  ) {}
  @Get() list() {
    return this.connections.list();
  }
  @Post() save(@Body() body: unknown) {
    const data = z
      .object({
        name: z.string().min(1).max(120),
        kind: ConnectionKindSchema,
        secret: z.record(z.string(), z.string()),
        id: z.string().optional(),
      })
      .parse(body);
    return this.connections.save(data.name, data.kind, data.secret, data.id);
  }
  @Post(':id/test') test(@Param('id') id: string) {
    return this.connections.test(id);
  }
  @Post(':id/authorize') authorize(@Param('id') id: string) {
    return this.connections.authorize(id);
  }
  @Post(':id/disconnect') disconnect(@Param('id') id: string, @Body() body: unknown) {
    const data = z.object({ appId: z.string().min(1).max(40).optional() }).parse(body);
    return this.lifecycle.disconnect(id, data.appId);
  }
  @Post(':id/apps/:appId/connect') connectApp(
    @Param('id') id: string,
    @Param('appId') appId: string,
  ) {
    return this.lifecycle.reconnectApp(id, appId);
  }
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
  @Get(':id/resources') @WorkspacePermission('editor') resources(
    @Param('id') id: string,
    @Query('kind') kind: string,
    @Query('value') value?: string,
  ) {
    return this.connections.resources(id, kind, value);
  }
  @Delete(':id') async remove(@Param('id') id: string) {
    return this.lifecycle.disconnect(id);
  }
}

@Controller('api/v1/connections')
@UseGuards(AuthGuard)
export class GoogleCallbackController {
  constructor(@Inject(Connections) private readonly connections: Connections) {}
  @Get('microsoft/callback') async microsoftCallback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Res() response: Response,
  ) {
    const result = await this.connections.microsoftCallback(
      z.string().parse(code),
      z.string().parse(state),
    );
    response.redirect(`${config.appUrl}/w/${result.workspaceId}?view=connections&connected=1`);
  }
  @Get('google/callback') async callback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Res() response: Response,
  ) {
    const result = await this.connections.callback(z.string().parse(code), z.string().parse(state));
    response.redirect(`${config.appUrl}/w/${result.workspaceId}?view=connections&connected=1`);
  }
}
