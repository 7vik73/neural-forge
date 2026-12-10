import { Body, Controller, Get, Inject, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { Database } from '../infrastructure/database.js';
import { AdminGuard } from './guards/admin-guard.js';
@Controller('api/v1/admin')
@UseGuards(AdminGuard)
export class AdminController {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(Accounts) private readonly accounts: Accounts,
  ) {}
  @Get('users') users() {
    return this.db.user.findMany({
      select: { ...safeUser, createdAt: true },
      orderBy: { createdAt: 'asc' },
    });
  }
  @Patch('users/:id') status(@Param('id') id: string, @Body() body: unknown) {
    const data = z
      .object({
        status: z.enum(['active', 'suspended', 'deleted']),
        isAdmin: z.boolean().optional(),
      })
      .parse(body);
    return this.accounts.status(id, data.status, data.isAdmin);
  }
  @Post('users/:id/recovery') async recovery(@Param('id') id: string) {
    const user = await this.db.user.findUniqueOrThrow({ where: { id } });
    if (user.status !== 'active') throw new Error('Reactivate this account first.');
    await this.db.accountToken.deleteMany({ where: { userId: id, purpose: 'reset' } });
    return this.accounts.token('reset', { userId: id, createdById: actor() });
  }
}

import { actor, safeUser } from './account-helpers.js';
import { Accounts } from './accounts.service.js';
