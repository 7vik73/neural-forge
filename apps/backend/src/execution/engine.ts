import { Inject, Injectable } from '@nestjs/common';
import { Database } from '../infrastructure/database.js';
import { ScheduledRun } from '../jobs/scheduled-run.js';
import { Operations } from '../operations/operations.js';
import { WorkflowPublishing } from '../workflows/workflow-publishing.js';
import { WorkflowValidation } from '../workflows/workflow-validation.js';
import { AIRetention } from './ai-retention.js';
import { ControlSteps } from './controls.js';
import { ExecutionRecovery } from './execution-recovery.js';
import { RunActions } from './run-actions.js';
import { RunCreation } from './run-creation.js';
import { RunProgress } from './run-progress.js';
import { StepExecutor } from './step-executor.js';
import { StepState } from './step-state.js';
export { lockRun } from './execution-locks.js';
export { retrySafe } from './execution-policy.js';
@Injectable()
export class ExecutionEngine {
  private readonly validation: WorkflowValidation;
  private readonly publishing: WorkflowPublishing;
  private readonly runs: RunCreation;
  private readonly scheduled: ScheduledRun;
  private readonly progress: RunProgress;
  private readonly executor: StepExecutor;
  private readonly actions: RunActions;
  private readonly recovery: ExecutionRecovery;
  constructor(@Inject(Database) db: Database, @Inject(Operations) operations: Operations) {
    const retention = new AIRetention();
    const state = new StepState(db);
    const controls = new ControlSteps(db, state);
    this.validation = new WorkflowValidation(operations);
    this.publishing = new WorkflowPublishing(db, this.validation);
    this.runs = new RunCreation(db, this.validation);
    this.scheduled = new ScheduledRun(db, this.runs);
    this.progress = new RunProgress(db, retention);
    this.executor = new StepExecutor(db, operations, state, controls);
    this.actions = new RunActions(db, retention);
    this.recovery = new ExecutionRecovery(db);
  }
  validate(...args: Parameters<WorkflowValidation['validate']>) {
    return this.validation.validate(...args);
  }
  publish(...args: Parameters<WorkflowPublishing['publish']>) {
    return this.publishing.publish(...args);
  }
  createRun(...args: Parameters<RunCreation['createRun']>) {
    return this.runs.createRun(...args);
  }
  scheduledRun(...args: Parameters<ScheduledRun['scheduledRun']>) {
    return this.scheduled.scheduledRun(...args);
  }
  advance(...args: Parameters<RunProgress['advance']>) {
    return this.progress.advance(...args);
  }
  execute(...args: Parameters<StepExecutor['execute']>) {
    return this.executor.execute(...args);
  }
  approve(...args: Parameters<RunActions['approve']>) {
    return this.actions.approve(...args);
  }
  cancel(...args: Parameters<RunActions['cancel']>) {
    return this.actions.cancel(...args);
  }
  retry(...args: Parameters<RunActions['retry']>) {
    return this.actions.retry(...args);
  }
  recover(...args: Parameters<ExecutionRecovery['recover']>) {
    return this.recovery.recover(...args);
  }
}
