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
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { WorkspaceGuard } from '../identity/guards/workspace-guard.js';
import { WorkspacePermission } from '../identity/guards/workspace-permission.js';
import { ConnectionLifecycle } from './connection-lifecycle.js';
import { Connections } from './connections.js';
@ApiTags('Connections')
@UseGuards(WorkspaceGuard)
@Controller('api/v1/workspaces/:workspaceId/connections')
export class ConnectionsController {
  constructor(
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
export { OAuthCallbackController as GoogleCallbackController } from './oauth-callback.controller.js';
