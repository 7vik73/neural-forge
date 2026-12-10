import { request } from './request.js';
import type { AIAdapter } from './types.js';
const retiredGeminiModels = new Set(['gemini-2.5-flash', 'gemini-2.5-flash-lite']);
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
