import { afterEach, expect, it, vi } from 'vitest';
import { geminiAdapter, ollamaAdapter, ollamaAnswer } from './ai-providers.js';
import { OperationError } from '@forge/contracts';
afterEach(() => vi.unstubAllGlobals());
const request = {
  model: 'gemini-2.5-flash',
  system: 'Classify public demo data.',
  prompt: 'A synthetic example.',
  schema: {
    type: 'object',
    properties: { label: { type: 'string' } },
    required: ['label'],
    additionalProperties: false,
  },
  credentials: { apiKey: 'fixture-key' },
};
it('sends Gemini schema and key separately and returns usage metadata', async () => {
  const transport = vi.fn().mockResolvedValue(
    Response.json({
      candidates: [
        { content: { parts: [{ thought: true, text: 'hidden' }, { text: '{"label":"demo"}' }] } },
      ],
      usageMetadata: { promptTokenCount: 15, candidatesTokenCount: 7 },
    }),
  );
  vi.stubGlobal('fetch', transport);
  expect(await geminiAdapter.chat(request)).toEqual({
    text: '{"label":"demo"}',
    inputTokens: 15,
    outputTokens: 7,
  });
  const [url, init] = transport.mock.calls[0]!;
  expect(url).not.toContain('fixture-key');
  expect(init.headers['x-goog-api-key']).toBe('fixture-key');
  const body = JSON.parse(init.body);
  expect(body.generationConfig.responseJsonSchema).toMatchObject({ required: ['label'] });
  expect(init.body).not.toContain('fixture-key');
});
it('reports Gemini quota limits with retry timing and no secret body disclosure', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue(
        Response.json(
          { error: { message: 'fixture-key should never leak' } },
          { status: 429, headers: { 'retry-after': '30' } },
        ),
      ),
  );
  const error = await geminiAdapter.chat(request).catch((e) => e);
  expect(error).toBeInstanceOf(OperationError);
  expect(error).toMatchObject({ transient: true, retryAfterMs: 30000 });
  expect(error.message).toContain('quota');
  expect(error.message).not.toContain('fixture-key');
});
it('rejects malformed and blocked Gemini answers', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(Response.json({ candidates: [{ finishReason: 'SAFETY' }] })),
  );
  await expect(geminiAdapter.chat(request)).rejects.toThrow('usable answer');
});
it('lists only Gemini text-generation models', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      Response.json({
        models: [
          { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-2.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-3.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/embedding', supportedGenerationMethods: ['embedContent'] },
          { name: 'models/image', supportedGenerationMethods: ['generateContent'] },
        ],
      }),
    ),
  );
  expect(await geminiAdapter.models(request.credentials)).toEqual([
    { name: 'gemini-3.5-flash-lite' },
  ]);
});
it('lists local Ollama models and sends a non-streaming chat request', async () => {
  const transport = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ models: [{ name: 'qwen3:4b' }] }))
    .mockResolvedValueOnce(Response.json({ remote_host: '' }))
    .mockResolvedValueOnce(
      Response.json({
        message: { content: '</think>Local summary.' },
        prompt_eval_count: 12,
        eval_count: 4,
      }),
    );
  vi.stubGlobal('fetch', transport);
  expect(await ollamaAdapter.models({ baseUrl: 'http://127.0.0.1:11434' })).toEqual([
    { name: 'qwen3:4b' },
  ]);
  await expect(
    ollamaAdapter.chat({
      ...request,
      model: 'qwen3:4b',
      credentials: { baseUrl: 'http://127.0.0.1:11434' },
      schema: undefined,
    }),
  ).resolves.toMatchObject({ text: 'Local summary.', inputTokens: 12, outputTokens: 4 });
  expect(transport.mock.calls[2]![0]).toBe('http://127.0.0.1:11434/api/chat');
  expect(JSON.parse(transport.mock.calls[2]![1].body).stream).toBe(false);
});
it('removes a completed Ollama thinking block', () => {
  expect(ollamaAnswer('<think>internal</think>Final answer')).toBe('Final answer');
});
