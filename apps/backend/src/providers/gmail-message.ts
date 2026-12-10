import { type JsonObject } from '@forge/contracts';
import { emailHtmlText } from './email-text.js';
export function gmailMessage(message: any): JsonObject {
  const header = (name: string) =>
    message.payload?.headers?.find((h: any) => h.name.toLowerCase() === name.toLowerCase())
      ?.value ?? '';
  const decode = (part: any, mime = 'text/plain'): string =>
    part?.mimeType === mime && part.body?.data
      ? Buffer.from(part.body.data, 'base64url').toString('utf8')
      : (part?.parts ?? [])
          .map((child: any) => decode(child, mime))
          .filter(Boolean)
          .join('\n');
  return {
    id: message.id ?? '',
    subject: header('Subject'),
    from: header('From'),
    to: header('To'),
    hasAttachment: JSON.stringify(message.payload ?? {}).includes('attachmentId'),
    text:
      decode(message.payload) ||
      emailHtmlText(decode(message.payload, 'text/html')) ||
      message.snippet ||
      '',
  };
}
