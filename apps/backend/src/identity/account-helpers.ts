import { HttpException } from '@nestjs/common';
import type { Request } from 'express';
import { createHmac } from 'node:crypto';
import { z } from 'zod';
import { config } from '../config.js';
import { accessScope } from './access-context.js';
export const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9_.-]{2,31}$/, 'Use 3–32 letters, numbers, dots, dashes or underscores.');
export const password = z.string().min(12).max(200);
export const actor = () => accessScope.getStore()!.userId!;
export const inviteRole = z.enum(['editor', 'viewer']);
export function inviteToken(id: string, generation: string) {
  return createHmac('sha256', Buffer.from(config.encryptionKey, 'hex'))
    .update(`${id}:${generation}`)
    .digest('hex');
}
export function inviteUrl(token: string) {
  return `${config.appUrl}/#invite=${encodeURIComponent(token)}`;
}
export const safeUser = {
  id: true,
  username: true,
  displayName: true,
  isAdmin: true,
  status: true,
  mustCompleteProfile: true,
  deletedAt: true,
} as const;
export function origin(req: Request) {
  if (
    req.headers.origin !== new URL(config.appUrl).origin ||
    req.headers['x-forge-request'] !== '1'
  )
    throw new HttpException('Open this action in the application.', 403);
}
