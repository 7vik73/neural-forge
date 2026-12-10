import { type AISettings } from '@forge/contracts';
import { createHash } from 'node:crypto';
import { config } from '../config.js';
import { Database } from '../infrastructure/database.js';
import { decrypt } from '../infrastructure/security.js';
import { aiAdapters } from './ai-providers.js';
export class AIModels {
  private modelCache = new Map<string, { until: number; models: { name: string }[] }>();
  constructor(private readonly db: Database) {}
  async credentials(choice?: AISettings) {
    const provider = choice?.provider ?? 'gemini';
    if (provider === 'ollama') return { baseUrl: config.ollamaUrl };
    if (!choice?.connectionId) throw new Error('Choose a Gemini connection in this workspace.');
    const record = await this.db.connection.findUniqueOrThrow({
      where: { id: choice.connectionId ?? '' },
    });
    if (record.kind !== provider)
      throw new Error('Choose a matching AI connection in this workspace.');
    return decrypt(record.secret);
  }
  async models(choice?: AISettings) {
    const provider = choice?.provider ?? 'gemini';
    const credentials = await this.credentials(choice);
    const key = provider + createHash('sha256').update(JSON.stringify(credentials)).digest('hex');
    const cached = this.modelCache.get(key);
    if (cached && cached.until > Date.now()) return cached.models;
    const models = await aiAdapters[provider]!.models(credentials);
    this.modelCache.set(key, { until: Date.now() + 60_000, models });
    return models;
  }
  async validateChoice(
    choice: AISettings | undefined,
    discover: (choice?: AISettings) => Promise<{ name: string }[]> = (choice) =>
      this.models(choice),
  ) {
    const provider = choice?.provider ?? 'gemini';
    if (!choice?.model)
      throw new Error('Choose an available AI model in workspace or workflow settings.');
    const models = await discover(choice);
    if (!models.some((model) => model.name === choice.model))
      throw new Error(
        'This AI model is unavailable. Choose an available model; no replacement was selected automatically.',
      );
    if (provider === 'ollama') return;
    if (!choice?.connectionId) throw new Error('Choose a Gemini connection in this workspace.');
    await this.credentials(choice);
    const record = await this.db.connection.findUniqueOrThrow({
      where: { id: choice.connectionId ?? '' },
    });
    if (record.status !== 'connected')
      throw new Error('Test or reconnect this AI account before running.');
  }
}
