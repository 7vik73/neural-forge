export { geminiAdapter } from './providers/gemini.js';
export { ollamaAdapter, ollamaAnswer } from './providers/ollama.js';
export type { AIAdapter, AIRequest, AIResult } from './providers/types.js';
import { geminiAdapter } from './providers/gemini.js';
import { ollamaAdapter } from './providers/ollama.js';
import type { AIAdapter } from './providers/types.js';
export const aiAdapters: Record<string, AIAdapter> = {
  gemini: geminiAdapter,
  ollama: ollamaAdapter,
};
