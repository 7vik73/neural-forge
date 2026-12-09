import { config as dotenv } from 'dotenv';
import { resolve } from 'node:path';
dotenv({ path: resolve(process.cwd(), '../../.env'), quiet: true });
dotenv({ quiet: true });
export const config = {
  port: Number(process.env.API_PORT ?? 4301),
  bindAddress: process.env.FORGE_CONTAINER === '1' ? '0.0.0.0' : '127.0.0.1',
  appUrl: process.env.APP_URL ?? 'http://localhost:4300',
  ollamaUrl: process.env.OLLAMA_URL ?? 'http://127.0.0.1:11434',
  hosted: process.env.FORGE_HOSTED === '1',
  maxActiveRuns: Number(process.env.MAX_ACTIVE_RUNS ?? 10),
  maxWorkspaces: Number(process.env.MAX_WORKSPACES_PER_ACCOUNT ?? 10),
  dailyAIRequests: Number(process.env.GEMINI_DAILY_REQUEST_LIMIT ?? 100),
  redisUrl: process.env.REDIS_URL ?? 'redis://127.0.0.1:46379',
  queueName: process.env.WORKFLOW_QUEUE ?? 'forge-execution',
  localFolder: process.env.LOCAL_FOLDER ?? resolve(process.cwd(), '../../.local/files'),
  workspaceStorage:
    process.env.WORKSPACE_STORAGE_ROOT ?? resolve(process.cwd(), '.local/workspaces'),
  encryptionKey: process.env.ENCRYPTION_KEY ?? '',
  schemaVersion: 5,
};
export function requireConfig() {
  if (!/^[a-f0-9]{64}$/.test(config.encryptionKey))
    throw new Error('Run the setup command to generate ENCRYPTION_KEY before starting.');
  const origin = new URL(config.appUrl);
  if (origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash)
    throw new Error('APP_URL must be a plain origin without a path or credentials.');
  if (config.hosted && origin.protocol !== 'https:')
    throw new Error('Hosted deployments require an HTTPS APP_URL.');
  const ollama = new URL(config.ollamaUrl);
  const localHosts = [
    'localhost',
    '127.0.0.1',
    '[::1]',
    ...(process.env.FORGE_CONTAINER === '1' ? ['host.docker.internal'] : []),
  ];
  if (ollama.protocol !== 'http:' || !localHosts.includes(ollama.hostname))
    throw new Error('OLLAMA_URL must point to a local Ollama server.');
  for (const limit of [config.maxActiveRuns, config.maxWorkspaces, config.dailyAIRequests])
    if (!Number.isSafeInteger(limit) || limit < 1)
      throw new Error('Usage limits must be positive integers.');
}
