import { SetMetadata } from '@nestjs/common';
import { type WorkspaceRole } from '../../workspaces/workspace-access.js';
export const WorkspacePermission = (role: WorkspaceRole) => SetMetadata('workspaceRole', role);
