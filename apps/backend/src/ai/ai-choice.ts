import { type AISettings, type JsonObject } from '@forge/contracts';
export function resolveAIChoice(
  root: AISettings | undefined,
  options: JsonObject,
): AISettings | undefined {
  if (options.provider && !['gemini', 'ollama'].includes(String(options.provider)))
    throw new Error('Choose Gemini or Ollama as the AI provider.');
  if (!root && !options.provider && !options.model && !options.connectionId) return undefined;
  return {
    provider: (options.provider
      ? String(options.provider)
      : (root?.provider ?? 'gemini')) as AISettings['provider'],
    model: options.model ? String(options.model) : root?.model,
    connectionId: options.connectionId ? String(options.connectionId) : root?.connectionId,
  };
}
