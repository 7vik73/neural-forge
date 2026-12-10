import { currentWorkspace } from '../identity/access-context.js';
import { decrypt } from '../infrastructure/security.js';
import type { EmailProvider } from './email-mailbox.js';
export function readEmailCursor(
  cursor: string,
  provider: EmailProvider,
  connectionId: string,
  query: string,
) {
  let saved: Record<string, string>;
  try {
    saved = decrypt(cursor);
  } catch {
    throw new Error('This email page expired. Refresh the list.');
  }
  if (
    saved.workspace !== currentWorkspace() ||
    saved.provider !== provider ||
    saved.connection !== connectionId ||
    saved.query !== query ||
    Number(saved.expires) < Date.now()
  )
    throw new Error('This email page expired or belongs to another search. Refresh the list.');
  return saved.token!;
}
