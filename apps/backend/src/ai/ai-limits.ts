import { OperationError } from '@forge/contracts';
import { Redis } from 'ioredis';
import { randomUUID } from 'node:crypto';
import { config } from '../config.js';
import { Database } from '../infrastructure/database.js';
export class AILimits {
  private readonly redis = new Redis(config.redisUrl, {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
  });
  constructor(private readonly db: Database) {}
  async acquire(signal?: AbortSignal) {
    const token = randomUUID(),
      started = Date.now();
    while ((await this.redis.set('forge:ai-slot', token, 'PX', 330_000, 'NX')) !== 'OK') {
      if (Date.now() - started > 300_000)
        throw new OperationError('AI is busy. Try again shortly.', true);
      if (signal?.aborted) throw new Error('Run cancelled.');
      await new Promise((r) => setTimeout(r, 500));
    }
    return { token, started };
  }
  async checkDailyQuota() {
    const since = new Date();
    since.setUTCHours(0, 0, 0, 0);
    const used = await this.db.aIUsage.count({ where: { createdAt: { gte: since } } });
    if (used >= config.dailyAIRequests)
      throw new OperationError(
        'This workspace reached its daily AI request limit. No paid fallback was used.',
      );
  }
  async release(token: string) {
    await this.redis.eval(
      "if redis.call('get',KEYS[1]) == ARGV[1] then return redis.call('del',KEYS[1]) else return 0 end",
      1,
      'forge:ai-slot',
      token,
    );
  }
  onModuleDestroy() {
    this.redis.disconnect();
  }
}
