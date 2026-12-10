import { afterEach, expect, it, vi } from 'vitest';
import { config } from '../config.js';
import { AILimits } from './ai-limits.js';
const clients: AILimits[] = [];
afterEach(() => {
  for (const client of clients.splice(0)) client.onModuleDestroy();
  vi.restoreAllMocks();
});
function fixture(count = 0) {
  const usage = vi.fn().mockResolvedValue(count);
  const limits = new AILimits({ aIUsage: { count: usage } } as any);
  clients.push(limits);
  return { limits, redis: (limits as any).redis, usage };
}
it('acquires a timed AI slot and releases only the matching lease token', async () => {
  const { limits, redis } = fixture();
  const reserve = vi.spyOn(redis, 'set').mockResolvedValue('OK');
  const release = vi.spyOn(redis, 'eval').mockResolvedValue(1);
  const { token } = await limits.acquire();
  expect(reserve).toHaveBeenCalledWith('forge:ai-slot', token, 'PX', 330_000, 'NX');
  await limits.release(token);
  expect(release.mock.calls[0]?.slice(1)).toEqual([1, 'forge:ai-slot', token]);
  expect(release.mock.calls[0]?.[0]).toContain("redis.call('get',KEYS[1]) == ARGV[1]");
});
it('rejects exhausted daily quota without selecting another provider', async () => {
  const { limits, usage } = fixture(config.dailyAIRequests);
  await expect(limits.checkDailyQuota()).rejects.toThrow('daily AI request limit');
  expect(usage).toHaveBeenCalledWith({ where: { createdAt: { gte: expect.any(Date) } } });
});
it('honors cancellation while waiting for an occupied AI slot', async () => {
  const { limits, redis } = fixture();
  vi.spyOn(redis, 'set').mockResolvedValue(null);
  await expect(limits.acquire(AbortSignal.abort())).rejects.toThrow('Run cancelled');
});
