import { NotFoundException } from '@nestjs/common';
import { AsyncLocalStorage } from 'node:async_hooks';
export type AccessContext = {
  userId?: string;
  workspaceId?: string;
  sessionId?: string;
  allowInactive?: boolean;
};
export const accessScope = new AsyncLocalStorage<AccessContext>();
export function currentWorkspace() {
  const id = accessScope.getStore()?.workspaceId;
  if (!id) throw new NotFoundException('Choose an accessible workspace.');
  return id;
}
