import { catalog } from '@forge/connectors';
import { Controller, Get, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../identity/guards/auth-guard.js';
@Controller('api/v1')
@UseGuards(AuthGuard)
export class PublicCatalogController {
  @Get('catalog') catalog() {
    return catalog;
  }
}
