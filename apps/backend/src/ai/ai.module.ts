import { Module } from '@nestjs/common';
import { WorkflowAI } from './ai.js';
@Module({ providers: [WorkflowAI], exports: [WorkflowAI] })
export class AIModule {}
