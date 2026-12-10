import type { JsonObject } from '@forge/contracts';
import { Body, Controller, Get, Inject, Patch, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { AdminGuard } from '../identity/guards/admin-guard.js';
import { Database, json } from '../infrastructure/database.js';
@ApiTags('System and owner session')
@Controller('api/v1/system')
export class InstallationSettingsController {
  constructor(@Inject(Database) private readonly db: Database) {}
  @Get('settings') @UseGuards(AdminGuard) async settings() {
    const { model: _legacyModel, ...settings } = (
      await this.db.installation.findUniqueOrThrow({ where: { id: 'owner' } })
    ).settings as JsonObject;
    return settings;
  }
  @Patch('settings') @UseGuards(AdminGuard) async updateSettings(@Body() body: unknown) {
    const settings = settingsSchema.parse(body);
    new Intl.DateTimeFormat('en', { timeZone: settings.timezone });

    await this.db.installation.update({
      where: { id: 'owner' },
      data: { settings: json(settings) },
    });
    return settings;
  }
}

const settingsSchema = z.object({
  timezone: z.string(),
  retentionDays: z.number().int().min(1).max(3650),
  retainAIDetails: z.boolean().default(false),
});
