import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { AuthGuard } from '../identity/guards/auth-guard.js';
import { WorkspaceGuard } from '../identity/guards/workspace-guard.js';
import { Database } from '../infrastructure/database.js';
import { authorizedWorkspace } from './workspace-access.js';
@Controller('api/v1/workspaces')
@UseGuards(AuthGuard)
export class WorkspaceNotesController {
  constructor(@Inject(Database) private readonly db: Database) {}
  @Get(':workspaceId/notes') @UseGuards(WorkspaceGuard) async notes(
    @Param('workspaceId') id: string,
  ) {
    await authorizedWorkspace(this.db.system, id, 'viewer');
    return this.db.note.findMany({ orderBy: { updatedAt: 'desc' } });
  }
  @Post(':workspaceId/notes') @UseGuards(WorkspaceGuard) async createNote(
    @Param('workspaceId') id: string,
    @Body() body: unknown,
  ) {
    await authorizedWorkspace(this.db.system, id, 'editor');
    const data = z
      .object({ title: z.string().trim().min(1).max(120), text: z.string().max(100_000) })
      .parse(body);
    return this.db.note.create({ data: { ...data, createdById: actor() } });
  }
  @Patch(':workspaceId/notes/:noteId') @UseGuards(WorkspaceGuard) async updateNote(
    @Param('workspaceId') id: string,
    @Param('noteId') noteId: string,
    @Body() body: unknown,
  ) {
    await authorizedWorkspace(this.db.system, id, 'editor');
    const data = z
      .object({ title: z.string().trim().min(1).max(120), text: z.string().max(100_000) })
      .parse(body);
    return this.db.note.update({ where: { id: noteId, workspaceId: id }, data });
  }
  @Delete(':workspaceId/notes/:noteId') @UseGuards(WorkspaceGuard) async deleteNote(
    @Param('workspaceId') id: string,
    @Param('noteId') noteId: string,
  ) {
    await authorizedWorkspace(this.db.system, id, 'editor');
    await this.db.note.delete({ where: { id: noteId, workspaceId: id } });
    return { ok: true };
  }
}

import { actor } from '../identity/account-helpers.js';
