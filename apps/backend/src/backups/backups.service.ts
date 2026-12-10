import { Inject, Injectable } from '@nestjs/common';
import { Database } from '../infrastructure/database.js';
import { Workspaces } from '../workspaces/workspaces.service.js';
import { WorkspaceExport } from './export.service.js';
import { WorkspaceRestore } from './restore.service.js';
@Injectable()
export class WorkspaceBackups {
  private readonly exporter: WorkspaceExport;
  private readonly restorer: WorkspaceRestore;
  constructor(@Inject(Database) db: Database, @Inject(Workspaces) workspaces: Workspaces) {
    this.exporter = new WorkspaceExport(db);
    this.restorer = new WorkspaceRestore(db, workspaces);
  }
  backup(...args: Parameters<WorkspaceExport['backup']>) {
    return this.exporter.backup(...args);
  }
  restore(...args: Parameters<WorkspaceRestore['restore']>) {
    return this.restorer.restore(...args);
  }
}
