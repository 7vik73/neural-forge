import { type AISettings, type JsonObject } from '@forge/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { currentWorkspace } from '../identity/access-context.js';
import { Database } from '../infrastructure/database.js';
import { AIActions } from './ai-actions.js';
import { AIModels } from './ai-models.js';
import { AIRequestRunner } from './ai-request-runner.js';
@Injectable()
export class WorkflowAI {
  private readonly modelService: AIModels;
  private readonly runner: AIRequestRunner;
  private readonly actions: AIActions;
  constructor(@Inject(Database) private readonly db: Database) {
    this.modelService = new AIModels(db);
    this.runner = new AIRequestRunner(db, this.modelService);
    this.actions = new AIActions(this);
  }
  credentials(...args: Parameters<AIModels['credentials']>) {
    return this.modelService.credentials(...args);
  }
  models(...args: Parameters<AIModels['models']>) {
    return this.modelService.models(...args);
  }
  validateChoice(choice?: AISettings) {
    return this.modelService.validateChoice(choice, (selected) => this.models(selected));
  }
  async settings() {
    const owner = await this.db.workspace.findUnique({ where: { id: currentWorkspace() } });
    return owner?.settings as JsonObject | undefined;
  }
  chat(...args: Parameters<AIRequestRunner['chat']>) {
    return this.runner.chat(...args);
  }
  process(...args: Parameters<AIActions['process']>) {
    return this.actions.process(...args);
  }
  onModuleDestroy(...args: Parameters<AIRequestRunner['onModuleDestroy']>) {
    return this.runner.onModuleDestroy(...args);
  }
}
