import type { JsonObject } from '@forge/contracts';
import { Body, Controller, Get, Inject, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Redis } from 'ioredis';
import { z } from 'zod';
import { WorkflowAI } from '../ai/ai.js';
import { config } from '../config.js';
import { AdminGuard, AuthGuard } from '../identity/auth.js';
import { Database, json } from '../infrastructure/database.js';
import { encrypt } from '../infrastructure/security.js';
const settingsSchema = z.object({
  timezone: z.string(),
  retentionDays: z.number().int().min(1).max(3650),
  retainAIDetails: z.boolean().default(false),
});

@ApiTags('System and owner session')
@Controller('api/v1/system')
export class SystemController {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(WorkflowAI) private readonly ai: WorkflowAI,
  ) {}
  @Get('bootstrap') async bootstrap() {
    return {
      initialized: (await this.db.user.count()) > 0,
      appUrl: config.appUrl,
    };
  }
  @Get('health') async health() {
    let database = false;
    let redis = false;
    let worker = false;
    await this.db.$queryRaw`SELECT 1`
      .then(() => {
        database = true;
      })
      .catch(() => {});
    const client = new Redis(config.redisUrl, {
      lazyConnect: true,
      connectTimeout: 2000,
      maxRetriesPerRequest: 0,
      retryStrategy: () => null,
    });
    client.on('error', () => {});
    try {
      await client.ping();
      redis = true;
      worker = !!(await client.get('forge:worker-heartbeat'));
    } catch {
    } finally {
      client.disconnect();
    }
    return { database, redis, worker, schemaVersion: config.schemaVersion };
  }
  @Get('integrations') @UseGuards(AuthGuard) async integrations() {
    return this.db.appCredential.findMany({ select: { provider: true, updatedAt: true } });
  }
  @Post('integrations/:provider') @UseGuards(AdminGuard) async integration(
    @Param('provider') provider: string,
    @Body() body: unknown,
  ) {
    z.enum(['google', 'microsoft']).parse(provider);
    const data = z
      .object({
        clientId: z.string().min(1),
        clientSecret: z.string().min(1),
        tenant: z.string().optional(),
      })
      .parse(body);
    const saved = await this.db.appCredential.upsert({
      where: { provider },
      create: { provider, secret: encrypt(data as Record<string, string>) },
      update: { secret: encrypt(data as Record<string, string>) },
      select: { provider: true, updatedAt: true },
    });
    return { ok: true, ...saved };
  }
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
