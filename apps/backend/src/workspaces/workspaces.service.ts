import { Inject, Injectable } from '@nestjs/common';
import { ExecutionEngine } from '../execution/engine.js';
import { Database } from '../infrastructure/database.js';
import { WorkspaceCore } from './workspace-core.service.js';
import { WorkspaceLifecycle } from './workspace-lifecycle.service.js';
import { WorkspaceMaintenance } from './workspace-maintenance.service.js';
@Injectable()
export class Workspaces {
  private readonly core: WorkspaceCore;
  private readonly lifecycle: WorkspaceLifecycle;
  private readonly cleaner: WorkspaceMaintenance;
  constructor(@Inject(Database) db: Database, @Inject(ExecutionEngine) engine: ExecutionEngine) {
    this.core = new WorkspaceCore(db);
    this.lifecycle = new WorkspaceLifecycle(db, engine, this.core);
    this.cleaner = new WorkspaceMaintenance(db, this.lifecycle);
  }
  create(...args: Parameters<WorkspaceCore['create']>) {
    return this.core.create(...args);
  }
  ensurePersonal(...args: Parameters<WorkspaceCore['ensurePersonal']>) {
    return this.core.ensurePersonal(...args);
  }
  owned(...args: Parameters<WorkspaceCore['owned']>) {
    return this.core.owned(...args);
  }
  stop(...args: Parameters<WorkspaceLifecycle['stop']>) {
    return this.lifecycle.stop(...args);
  }
  trash(...args: Parameters<WorkspaceLifecycle['trash']>) {
    return this.lifecycle.trash(...args);
  }
  restore(...args: Parameters<WorkspaceLifecycle['restore']>) {
    return this.lifecycle.restore(...args);
  }
  purge(...args: Parameters<WorkspaceLifecycle['purge']>) {
    return this.lifecycle.purge(...args);
  }
  maintenance(...args: Parameters<WorkspaceMaintenance['maintenance']>) {
    return this.cleaner.maintenance(...args);
  }
}
