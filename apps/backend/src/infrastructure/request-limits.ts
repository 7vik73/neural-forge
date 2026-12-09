import { HttpException, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { Redis } from 'ioredis';
import { config } from '../config.js';
import { digest } from './security.js';

@Injectable()
export class RequestLimits {
  private readonly redis = new Redis(config.redisUrl, {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    retryStrategy: () => null,
  });
  constructor() {
    this.redis.on('error', () => {});
  }

  async auth(request: Request, action: 'login' | 'register' | 'recover') {
    // Hosted ingress overwrites X-Real-IP; the frontend then overwrites this header.
    const forwarded =
      config.hosted && process.env.FORGE_CONTAINER === '1'
        ? request.headers['x-forge-client-ip']
        : undefined;
    const address = typeof forwarded === 'string' ? forwarded : (request.ip ?? 'unknown');
    const limit = action === 'register' ? 10 : 30;
    const key = `forge:auth:${action}:${digest(address)}`;
    try {
      const count = Number(
        await this.redis.eval(
          "local n=redis.call('INCR',KEYS[1]);if n==1 then redis.call('PEXPIRE',KEYS[1],ARGV[1]) end;return n",
          1,
          key,
          900_000,
        ),
      );
      if (count > limit)
        throw new HttpException('Too many attempts. Try again in 15 minutes.', 429);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        'Sign-in protection is temporarily unavailable. Try again shortly.',
        503,
      );
    }
  }

  async onModuleDestroy() {
    this.redis.disconnect();
  }
}
