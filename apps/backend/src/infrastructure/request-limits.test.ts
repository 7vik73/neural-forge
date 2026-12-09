import { afterEach, expect, it, vi } from 'vitest';
import { RequestLimits } from './request-limits.js';
import { config } from '../config.js';
import { digest } from './security.js';
const clients: RequestLimits[] = [];
afterEach(async () => {
  for (const client of clients.splice(0)) await client.onModuleDestroy();
  vi.restoreAllMocks();
});
function fixture() {
  const client = new RequestLimits();
  clients.push(client);
  return { client, redis: (client as any).redis };
}
it('fails closed when shared sign-in protection is unavailable', async () => {
  const { client, redis } = fixture();
  vi.spyOn(redis, 'eval').mockRejectedValue(new Error('unavailable'));
  await expect(client.auth({ ip: '127.0.0.1', headers: {} } as any, 'login')).rejects.toMatchObject(
    { status: 503 },
  );
});
it('ignores a forged proxy identity outside hosted mode and rejects excessive attempts', async () => {
  const { client, redis } = fixture();
  const old = config.hosted;
  config.hosted = false;
  const evaluate = vi.spyOn(redis, 'eval').mockResolvedValue(31);
  try {
    await expect(
      client.auth({ ip: '127.0.0.1', headers: { 'x-forge-client-ip': 'forged' } } as any, 'login'),
    ).rejects.toMatchObject({ status: 429 });
    expect(evaluate.mock.calls[0]?.[2]).toBe(`forge:auth:login:${digest('127.0.0.1')}`);
  } finally {
    config.hosted = old;
  }
});
