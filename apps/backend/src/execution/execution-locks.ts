import { type Tx } from '../infrastructure/database.js';
export async function lockRun(tx: Tx, id: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${id}))`;
}
