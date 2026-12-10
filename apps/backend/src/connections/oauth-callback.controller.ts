import { Controller, Get, Inject, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { AuthGuard } from '../identity/guards/auth-guard.js';
import { Connections } from './connections.js';
@Controller('api/v1/connections')
@UseGuards(AuthGuard)
export class OAuthCallbackController {
  constructor(@Inject(Connections) private readonly connections: Connections) {}
  @Get('microsoft/callback') async microsoftCallback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Res() response: Response,
  ) {
    const result = await this.connections.microsoftCallback(
      z.string().parse(code),
      z.string().parse(state),
    );
    response.redirect(`${config.appUrl}/w/${result.workspaceId}?view=connections&connected=1`);
  }
  @Get('google/callback') async callback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Res() response: Response,
  ) {
    const result = await this.connections.callback(z.string().parse(code), z.string().parse(state));
    response.redirect(`${config.appUrl}/w/${result.workspaceId}?view=connections&connected=1`);
  }
}
