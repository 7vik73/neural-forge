import { ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { accessScope, currentWorkspace } from '../identity/access-context.js';
export type WorkspaceRole = 'owner' | 'editor' | 'viewer';
const rank = { owner: 3, editor: 2, viewer: 1 };
export async function authorizedWorkspace(db: any, id: string, minimum: WorkspaceRole = 'viewer') {
  const context = accessScope.getStore();
  if (
    context?.sessionId &&
    !(await db.session.findFirst({
      where: { id: context.sessionId, userId: context.userId, expiresAt: { gt: new Date() } },
    }))
  )
    throw new UnauthorizedException('Your session expired. Sign in again.');
  const workspace = await db.workspace.findFirst({
    where: {
      id,
      ...(!context?.allowInactive ? { deletedAt: null, owner: { status: 'active' } } : {}),
    },
    include: { members: true },
  });
  if (!workspace) throw new NotFoundException('This workspace is unavailable.');
  let role: WorkspaceRole = 'owner';
  if (context?.userId) {
    const user = await db.user.findFirst({ where: { id: context.userId, status: 'active' } });
    if (!user) throw new UnauthorizedException('Your account is unavailable.');
    role =
      workspace.ownerId === user.id
        ? 'owner'
        : workspace.members.find((m: any) => m.userId === user.id)?.role;
    if (!role) throw new NotFoundException('This workspace is unavailable.');
  }
  if (rank[role] < rank[minimum])
    throw new ForbiddenException(`This action requires ${minimum} access.`);
  return { ...workspace, role };
}
export async function requireWorkspaceRole(db: any, minimum: WorkspaceRole) {
  return authorizedWorkspace(db.system ?? db, currentWorkspace(), minimum);
}
