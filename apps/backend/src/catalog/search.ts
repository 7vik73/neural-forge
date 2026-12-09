import { catalog, operationText, searchCandidates } from '@forge/connectors';
import { Injectable } from '@nestjs/common';
import { fileURLToPath } from 'node:url';

@Injectable()
export class CatalogSearch {
  private ready:
    | Promise<{ embed: (text: string) => Promise<number[]>; vectors: number[][] }>
    | undefined;
  private lastFailure = 0;
  private load() {
    if (!this.ready && Date.now() - this.lastFailure > 60_000)
      this.ready = (async () => {
        const { env, pipeline } = await import('@huggingface/transformers');
        env.allowRemoteModels = false;
        env.localModelPath =
          process.env.SEARCH_MODEL_DIR ||
          fileURLToPath(new URL('../../../../.local/search-models/', import.meta.url));
        const extractor = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', {
          dtype: 'q8',
        });
        const embed = async (text: string) =>
          Array.from(
            (await extractor(text, { pooling: 'mean', normalize: true })).data,
          ) as number[];
        const vectors = [];
        for (const node of catalog) vectors.push(await embed(operationText(node)));
        return { embed, vectors };
      })().catch((error) => {
        this.ready = undefined;
        this.lastFailure = Date.now();
        throw error;
      });
    return this.ready;
  }
  async find(query: string, kind: 'trigger' | 'action', app?: string) {
    query = query.trim().slice(0, 300);
    const candidates = searchCandidates(catalog, query, kind, app);
    if (!query) return { mode: 'browse', items: candidates.map((c) => c.node) };
    let mode = 'keyword';
    try {
      const local = await this.load();
      if (local) {
        const vector = await local.embed(query);
        for (const candidate of candidates) {
          const other = local.vectors[catalog.indexOf(candidate.node)]!;
          const similarity = vector.reduce((sum, x, i) => sum + x * other[i]!, 0);
          candidate.score = candidate.score * 0.55 + Math.max(0, similarity) * 0.45;
        }
        mode = 'semantic';
      }
    } catch {
      /* Keyword matching stays available if local assets are missing. */
    }
    return {
      mode,
      items: candidates
        .filter((c) => c.score >= (mode === 'semantic' ? 0.18 : 0.01))
        .sort((a, b) => b.score - a.score)
        .slice(0, 12)
        .map((c) => c.node),
    };
  }
}
