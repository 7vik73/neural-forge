import { config } from '../../config.js';
import { request } from './request.js';
import type { AIAdapter } from './types.js';
export function ollamaAnswer(content: string) {
  const end = content.toLowerCase().lastIndexOf('</think>');
  const answer = (end >= 0 ? content.slice(end + '</think>'.length) : content).trim();
  if (!answer || /<think>/i.test(answer))
    throw new Error(
      'Ollama did not finish its answer. Try a smaller input or choose another local model.',
    );
  return answer;
}
export const ollamaAdapter: AIAdapter = {
  async models(credentials) {
    const baseUrl = String(credentials.baseUrl ?? config.ollamaUrl).replace(/\/$/, '');
    const body = await request(
      `${baseUrl}/api/tags`,
      { signal: AbortSignal.timeout(5000) },
      'Ollama',
    );
    return (body.models ?? [])
      .filter((m: any) => !String(m.name ?? '').includes('cloud'))
      .map((m: any) => ({ name: String(m.name) }));
  },
  async chat(r) {
    const baseUrl = String(r.credentials.baseUrl ?? config.ollamaUrl).replace(/\/$/, '');
    const details = await request(
      `${baseUrl}/api/show`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: r.model }),
        signal: AbortSignal.timeout(5000),
      },
      'Ollama',
    );
    if (details.remote_host || details.remote_model)
      throw new Error('Choose a downloaded local Ollama model.');
    const body = await request(
      `${baseUrl}/api/chat`,
      {
        method: 'POST',
        signal: r.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: r.model,
          stream: false,
          think: false,
          messages: [
            { role: 'system', content: r.system },
            { role: 'user', content: r.prompt },
          ],
          ...(r.schema ? { format: r.schema } : {}),
          options: { temperature: 0, num_ctx: 8192, num_predict: 4096 },
        }),
      },
      'Ollama',
    );
    return {
      text: ollamaAnswer(body.message?.content ?? ''),
      inputTokens: body.prompt_eval_count,
      outputTokens: body.eval_count,
    };
  },
};
