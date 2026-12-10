import { Controller, Get, Inject } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Redis } from 'ioredis';
import { config } from '../config.js';
import { Database } from '../infrastructure/database.js';
@ApiTags('System and owner session')
@Controller('api/v1/system')
export class HealthController {
  constructor(@Inject(Database) private readonly db: Database) {}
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
}
