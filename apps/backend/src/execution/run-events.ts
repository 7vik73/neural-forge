import type { Request, Response } from 'express';
import { Database } from '../infrastructure/database.js';
export class RunEvents {
  constructor(private readonly db: Database) {}
  async events(id: string, after: string | undefined, req: Request, response: Response) {
    await this.db.run.findUniqueOrThrow({ where: { id } });
    let cursor = BigInt(after ?? String(req.headers['last-event-id'] ?? '0'));
    response.status(200).set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    response.flushHeaders();
    let busy = false;
    const send = async () => {
      if (busy) return;
      busy = true;
      try {
        const events = await this.db.executionEvent.findMany({
          where: { runId: id, id: { gt: cursor } },
          orderBy: { id: 'asc' },
          take: 200,
        });
        for (const e of events) {
          cursor = e.id;
          response.write(
            `id: ${e.id}\ndata: ${JSON.stringify({ type: e.type, data: e.data, createdAt: e.createdAt })}\n\n`,
          );
        }
        if (!events.length) response.write(': heartbeat\n\n');
      } catch {
        response.end();
      } finally {
        busy = false;
      }
    };
    const timer = setInterval(() => {
      void send();
    }, 1000);
    req.on('close', () => clearInterval(timer));
    await send();
  }
}
