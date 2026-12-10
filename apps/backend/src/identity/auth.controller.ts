import {
  Body,
  Controller,
  Get,
  HttpException,
  Inject,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Database } from '../infrastructure/database.js';
import { RequestLimits } from '../infrastructure/request-limits.js';
import { Workspaces } from '../workspaces/workspaces.service.js';
import { AuthGuard } from './guards/auth-guard.js';
@Controller('api/v1/auth')
export class AuthController {
  private readonly authentication: AuthenticationService;
  private readonly passwords: PasswordsService;
  constructor(
    @Inject(Database) db: Database,
    @Inject(Accounts) private readonly accounts: Accounts,
    @Inject(RequestLimits) private readonly limits: RequestLimits,
    @Inject(Workspaces) workspaces: Workspaces,
  ) {
    this.authentication = new AuthenticationService(db, accounts, workspaces);
    this.passwords = new PasswordsService(db, accounts);
  }
  @Post('register') async register(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    origin(req);
    await this.limits.auth(req, 'register');
    return this.accounts.setSession(response, await this.authentication.register(body));
  }
  @Post('setup') setup() {
    throw new HttpException('Create an account on the Sign up page.', 410);
  }
  @Post('login') async login(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    origin(req);
    await this.limits.auth(req, 'login');
    return this.accounts.setSession(response, await this.authentication.login(body));
  }
  @Get('me') @UseGuards(AuthGuard) me() {
    return this.authentication.me();
  }
  @Post('logout') @UseGuards(AuthGuard) async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.authentication.logout(req.cookies.forge_session);
    response.clearCookie('forge_session', { path: '/' });
    return { ok: true };
  }
  @Post('invitation') accept() {
    throw new HttpException('Open the invite link in your browser to create your account.', 400);
  }
  @Post('recover') async recover(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    origin(req);
    await this.limits.auth(req, 'recover');
    const result = await this.passwords.recover(body);
    response.clearCookie('forge_session', { path: '/' });
    return result;
  }
}

import { origin } from './account-helpers.js';
import { Accounts } from './accounts.service.js';

import { AuthenticationService } from './authentication.service.js';
import { PasswordsService } from './passwords.service.js';
