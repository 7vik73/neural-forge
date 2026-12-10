import { Body, Controller, Delete, Inject, Patch, Post, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { Database } from '../infrastructure/database.js';
import { AuthGuard } from './guards/auth-guard.js';
@Controller('api/v1/account')
@UseGuards(AuthGuard)
export class AccountController {
  private readonly profileService: ProfileService;
  private readonly passwords: PasswordsService;
  constructor(
    @Inject(Database) db: Database,
    @Inject(Accounts) private readonly accounts: Accounts,
  ) {
    this.profileService = new ProfileService(db, accounts);
    this.passwords = new PasswordsService(db, accounts);
  }
  @Patch() async profile(@Body() body: unknown) {
    return this.profileService.profile(body);
  }
  @Post('password') async changePassword(
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.accounts.setSession(response, await this.passwords.changePassword(body));
  }
  @Delete() async remove(@Body() body: unknown, @Res({ passthrough: true }) response: Response) {
    const result = await this.profileService.remove(body);
    response.clearCookie('forge_session', { path: '/' });
    return result;
  }
}

import { Accounts } from './accounts.service.js';

import { PasswordsService } from './passwords.service.js';
import { ProfileService } from './profile.service.js';
