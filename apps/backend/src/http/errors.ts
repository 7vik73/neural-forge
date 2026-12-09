import { ArgumentsHost, Catch, ExceptionFilter, HttpException } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { redact } from '../infrastructure/security.js';
@Catch()
export class Errors implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    const e = exception as Error & { code?: string };
    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : e.code === 'P2025'
          ? 404
          : e.code === 'P2002'
            ? 409
            : 400;
    const message = e.code?.startsWith('P')
      ? e.code === 'P2025'
        ? 'This item was not found.'
        : e.code === 'P2002'
          ? 'This item already exists or changed. Reload and try again.'
          : 'The database operation could not be completed.'
      : exception instanceof z.ZodError
        ? exception.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
        : redact(e.message ?? 'The request could not be completed.');
    response.status(status).json({ message });
  }
}
