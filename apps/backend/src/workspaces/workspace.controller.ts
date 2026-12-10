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
import { z } from 'zod';
import { AuthGuard } from '../identity/guards/auth-guard.js';
import { Database } from '../infrastructure/database.js';
import { defaultSettings, trashDeadline } from './workspace-defaults.js';
import { Workspaces } from './workspaces.service.js';
@Controller('api/v1/workspaces')
@UseGuards(AuthGuard)
export class WorkspaceController {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(Workspaces) private readonly workspaces: Workspaces,
    @Inject(Accounts) private readonly accounts: Accounts,
  ) {}
  @Get() async list(@Query('trash') trash?: string) {
    const owned = await this.db.workspace.count({ where: { ownerId: actor() } });
    if (!owned) await this.workspaces.ensurePersonal(actor());
    const rows = await this.db.workspace.findMany({
      where:
        trash === 'true'
          ? { ownerId: actor(), deletedAt: { gt: trashDeadline() } }
          : {
              deletedAt: null,
              owner: { status: 'active' },
              OR: [{ ownerId: actor() }, { members: { some: { userId: actor() } } }],
            },
      include: { members: true },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((w) => ({
      id: w.id,
      name: w.name,
      deletedAt: w.deletedAt,
      createdAt: w.createdAt,
      role: w.ownerId === actor() ? 'owner' : w.members.find((m) => m.userId === actor())!.role,
      shared: w.members.length > 0,
    }));
  }
  @Post() async create(@Body() body: unknown) {
    const { name } = z.object({ name: z.string().trim().min(1).max(80) }).parse(body);
    const settings = (await this.db.installation.findUnique({ where: { id: 'owner' } }))
      ?.settings as any;
    const workspace = await this.workspaces.create(actor(), name, {
      ...defaultSettings(),
      ...settings,
    });
    return { id: workspace.id, name: workspace.name };
  }
  @Patch(':workspaceId') async rename(@Param('workspaceId') id: string, @Body() body: unknown) {
    const { name } = z.object({ name: z.string().trim().min(1).max(80) }).parse(body);
    await this.workspaces.owned(id, actor());
    return this.db.workspace.update({
      where: { id },
      data: { name },
      select: { id: true, name: true },
    });
  }
  @Delete(':workspaceId') trash(@Param('workspaceId') id: string) {
    return this.workspaces.trash(id, actor());
  }
  @Post(':workspaceId/restore') async restore(@Param('workspaceId') id: string) {
    await this.workspaces.restore(id, actor());
    return { ok: true };
  }
  @Post(':workspaceId/purge') async purge(@Param('workspaceId') id: string, @Body() body: unknown) {
    const data = z.object({ password: z.string() }).parse(body);
    await this.accounts.confirm(actor(), data.password);
    await this.workspaces.owned(id, actor(), true);
    await this.workspaces.purge(id);
    return { ok: true };
  }
}

import { actor } from '../identity/account-helpers.js';
import { Accounts } from '../identity/accounts.service.js';
