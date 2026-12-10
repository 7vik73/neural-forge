import { AISettingsSchema, Limits, OperationError, type AISettings } from '@forge/contracts';
import { Redis } from 'ioredis';
import { randomUUID } from 'node:crypto';
import { config } from '../config.js';
import { Database } from '../infrastructure/database.js';
import { AIModels } from './ai-models.js';
import { aiAdapters } from './ai-providers.js';
export class AIRequestRunner {
  private readonly redis = new Redis(config.redisUrl, {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
  });
  constructor(
    private readonly db: Database,
    private readonly models: AIModels,
  ) {}
  async onModuleDestroy() {
    this.redis.disconnect();
  }
  async chat(
    system: string,
    prompt: string,
    schema?: object,
    signal?: AbortSignal,
    choice?: AISettings,
  ) {
    if (Buffer.byteLength(prompt) > Limits.textBytes)
      throw new Error('This text is too large. Split it into smaller inputs.');
    if (choice) choice = AISettingsSchema.parse(choice);
    await this.models.validateChoice(choice);
    const provider = choice?.provider ?? 'gemini';
    if (!choice?.model)
      throw new Error('Choose an available AI model in workspace or workflow settings.');
    const model = choice.model;
    const credentials = await this.models.credentials(choice);
    const token = randomUUID(),
      started = Date.now();
    while ((await this.redis.set('forge:ai-slot', token, 'PX', 330_000, 'NX')) !== 'OK') {
      if (Date.now() - started > 300_000)
        throw new OperationError('AI is busy. Try again shortly.', true);
      if (signal?.aborted) throw new Error('Run cancelled.');
      await new Promise((r) => setTimeout(r, 500));
    }
    let outcome = 'failed';
    let result: { text: string; inputTokens?: number; outputTokens?: number } | undefined;
    try {
      const since = new Date();
      since.setUTCHours(0, 0, 0, 0);
      const used = await this.db.aIUsage.count({ where: { createdAt: { gte: since } } });
      if (used >= config.dailyAIRequests)
        throw new OperationError(
          'This workspace reached its daily AI request limit. No paid fallback was used.',
        );
      result = await aiAdapters[provider]!.chat({
        model,
        system,
        prompt,
        schema,
        credentials,
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(Limits.aiTimeoutMs)])
          : AbortSignal.timeout(Limits.aiTimeoutMs),
      });
      outcome = 'succeeded';
      return { ...result, provider, model, durationMs: Date.now() - started };
    } finally {
      await this.db.aIUsage
        .create({
          data: {
            provider,
            model,
            durationMs: Date.now() - started,
            outcome,
            inputTokens: result?.inputTokens,
            outputTokens: result?.outputTokens,
          },
        })
        .catch(() => {});
      await this.redis.eval(
        "if redis.call('get',KEYS[1]) == ARGV[1] then return redis.call('del',KEYS[1]) else return 0 end",
        1,
        'forge:ai-slot',
        token,
      );
    }
  }
}
