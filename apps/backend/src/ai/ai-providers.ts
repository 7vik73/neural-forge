import { OperationError } from '@forge/contracts';
import { config } from '../config.js';

export type AIRequest = {
  model: string;
  system: string;
  prompt: string;
  schema?: object;
  credentials: Record<string, string>;
  signal?: AbortSignal;
};
export type AIResult = { text: string; inputTokens?: number; outputTokens?: number };
export interface AIAdapter {
  models(credentials: Record<string, string>): Promise<{ name: string }[]>;
  chat(request: AIRequest): Promise<AIResult>;
}

// Google may continue returning retired model IDs from the catalog for a short
// period after they stop accepting new users. Keep those IDs out of the picker
// so a fresh installation cannot save a model that will immediately 404.
const retiredGeminiModels = new Set(['gemini-2.5-flash', 'gemini-2.5-flash-lite']);
async function request(url: string, init: RequestInit, provider: string) {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      redirect: 'error',
      signal: init.signal ?? AbortSignal.timeout(300_000),
    });
  } catch (error) {
    if (init.signal?.aborted) throw new Error('AI request cancelled.');
    throw new OperationError(
      `${provider} could not be reached. Check the connection and try again.`,
      true,
    );
  }
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    let reason = String(detail?.error?.message || '')
      .replace(/AIza[\w-]+/g, '[redacted]')
      .slice(0, 350);
    const headers = new Headers(init.headers);
    for (const name of ['x-goog-api-key', 'authorization']) {
      const secret = headers.get(name);
      if (secret) reason = reason.split(secret).join('[redacted]');
    }
    const delay = response.headers.get('retry-after');
    const retryAfterMs = delay
      ? /^\d+(\.\d+)?$/.test(delay)
        ? Number(delay) * 1000
        : Math.max(0, Date.parse(delay) - Date.now())
      : undefined;
    throw new OperationError(
      response.status === 429
        ? `${provider} quota or rate limit reached. Check your project limits; no other provider was used.`
        : response.status === 401 || response.status === 403
          ? `${provider} rejected this connection. Check its API key and permissions.`
          : `${provider} returned HTTP ${response.status}.${reason ? ` ${reason}` : ' Check the connection and selected model.'}`,
      response.status === 429 || response.status >= 500,
      false,
      retryAfterMs,
    );
  }
  return response.json();
}
export const geminiAdapter: AIAdapter = {
  async models(c) {
    const body = await request(
      'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000',
      { headers: { 'x-goog-api-key': c.apiKey! } },
      'Gemini',
    );
    return body.models
      .filter(
        (m: any) =>
          m.supportedGenerationMethods?.includes('generateContent') &&
          !/image|audio|tts|live/.test(m.name) &&
          !retiredGeminiModels.has(String(m.name).replace(/^models\//, '')),
      )
      .map((m: any) => ({ name: m.name.replace(/^models\//, '') }));
  },
  async chat(r) {
    const { $schema, ...schema } = (r.schema ?? {}) as any;
    const body = await request(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(r.model)}:generateContent`,
      {
        method: 'POST',
        signal: r.signal,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': r.credentials.apiKey! },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: r.system }] },
          contents: [{ role: 'user', parts: [{ text: r.prompt }] }],
          generationConfig: {
            temperature: 0,
            maxOutputTokens: 4096,
            ...(r.schema
              ? { responseMimeType: 'application/json', responseJsonSchema: schema }
              : {}),
          },
        }),
      },
      'Gemini',
    );
    const text = body.candidates?.[0]?.content?.parts
      ?.filter((p: any) => !p.thought)
      .map((p: any) => p.text ?? '')
      .join('')
      .trim();
    if (!text)
      throw new Error(
        'Gemini did not return a usable answer. Check safety feedback or shorten the input.',
      );
    return {
      text,
      inputTokens: body.usageMetadata?.promptTokenCount,
      outputTokens: body.usageMetadata?.candidatesTokenCount,
    };
  },
};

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

export const aiAdapters: Record<string, AIAdapter> = {
  gemini: geminiAdapter,
  ollama: ollamaAdapter,
};
