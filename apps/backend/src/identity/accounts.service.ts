import { Inject, Injectable } from '@nestjs/common';
import { Database } from '../infrastructure/database.js';
import { WorkspaceInvites } from '../workspaces/workspace-invites.service.js';
import { Workspaces } from '../workspaces/workspaces.service.js';
import { AccountCredentials } from './account-credentials.js';
import { AccountStatus } from './account-status.service.js';
import { Sessions } from './sessions.service.js';
@Injectable()
export class Accounts {
  private readonly credentials: AccountCredentials;
  private readonly sessions: Sessions;
  private readonly invites: WorkspaceInvites;
  private readonly statusService: AccountStatus;
  constructor(@Inject(Database) db: Database, @Inject(Workspaces) workspaces: Workspaces) {
    this.credentials = new AccountCredentials(db);
    this.sessions = new Sessions(db, this.credentials);
    this.invites = new WorkspaceInvites(db);
    this.statusService = new AccountStatus(db, workspaces, this.credentials);
  }
  lockedUser(...args: Parameters<AccountCredentials['lockedUser']>) {
    return this.credentials.lockedUser(...args);
  }
  confirm(...args: Parameters<AccountCredentials['confirm']>) {
    return this.credentials.confirm(...args);
  }
  token(...args: Parameters<AccountCredentials['token']>) {
    return this.credentials.token(...args);
  }
  createSession(...args: Parameters<Sessions['createSession']>) {
    return this.sessions.createSession(...args);
  }
  setSession(...args: Parameters<Sessions['setSession']>) {
    return this.sessions.setSession(...args);
  }
  authenticate(...args: Parameters<Sessions['authenticate']>) {
    return this.sessions.authenticate(...args);
  }
  session(...args: Parameters<Sessions['session']>) {
    return this.sessions.session(...args);
  }
  createWorkspaceInvite(...args: Parameters<WorkspaceInvites['createWorkspaceInvite']>) {
    return this.invites.createWorkspaceInvite(...args);
  }
  listWorkspaceInvites(...args: Parameters<WorkspaceInvites['listWorkspaceInvites']>) {
    return this.invites.listWorkspaceInvites(...args);
  }
  revokeWorkspaceInvite(...args: Parameters<WorkspaceInvites['revokeWorkspaceInvite']>) {
    return this.invites.revokeWorkspaceInvite(...args);
  }
  resolveWorkspaceInvite(...args: Parameters<WorkspaceInvites['resolveWorkspaceInvite']>) {
    return this.invites.resolveWorkspaceInvite(...args);
  }
  activeAdmin(...args: Parameters<AccountStatus['activeAdmin']>) {
    return this.statusService.activeAdmin(...args);
  }
  status(...args: Parameters<AccountStatus['status']>) {
    return this.statusService.status(...args);
  }
}
