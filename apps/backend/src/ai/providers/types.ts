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
