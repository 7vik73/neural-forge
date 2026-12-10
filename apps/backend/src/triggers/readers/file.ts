import { type JsonObject, type WorkflowNode } from '@forge/contracts';
import { Operations } from '../../operations/operations.js';
import type { Incoming } from '../types.js';
export class FileReader {
  constructor(private readonly operations: Operations) {}
  async read(
    node: WorkflowNode,
    previous?: JsonObject,
  ): Promise<{ events: Incoming[]; checkpoint: JsonObject }> {
    const initialized = previous?.initialized === true;
    const events: Incoming[] = [];
    switch (node.type) {
      case 'trigger.file': {
        const files = await this.operations.files.list(String(node.config.folder ?? ''));
        const seen = new Set((previous?.seen ?? []) as string[]);
        if (initialized)
          for (const file of files)
            if (!seen.has(file.path))
              events.push({ key: file.path, input: await this.operations.files.read(file.path) });
        return { events, checkpoint: { initialized: true, seen: files.map((f) => f.path) } };
      }
    }
    return { events, checkpoint: { initialized: true } };
  }
}
