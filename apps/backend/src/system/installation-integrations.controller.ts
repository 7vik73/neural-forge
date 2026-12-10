import { Body, Controller, Get, Inject, Param, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { AdminGuard } from '../identity/guards/admin-guard.js';
import { AuthGuard } from '../identity/guards/auth-guard.js';
import { Database } from '../infrastructure/database.js';
import { encrypt } from '../infrastructure/security.js';
@ApiTags('System and owner session')
@Controller('api/v1/system')
export class InstallationIntegrationsController {
  constructor(@Inject(Database) private readonly db: Database) {}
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
}
