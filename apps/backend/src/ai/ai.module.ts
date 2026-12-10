import { Module } from '@nestjs/common';
import { WorkflowAI } from './ai.js';
@Module({ controllers: [AIController], providers: [WorkflowAI], exports: [WorkflowAI] })
export class AIModule {}

import { AIController } from './ai.controller.js';
