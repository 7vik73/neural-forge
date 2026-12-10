import { z } from 'zod';

export const EMAIL_SELECTION_LIMIT = 50;
export const EmailSummarySchema = z
  .object({
    id: z.string().min(1).max(2048),
    subject: z.string().max(1000),
    from: z.string().max(1000),
    receivedAt: z.string().max(100),
    preview: z.string().max(300),
  })
  .strict();
export type EmailSummary = z.infer<typeof EmailSummarySchema>;
export type EmailPage = {
  items: EmailSummary[];
  cursor?: string;
  matchCount: number | null;
  moreThanLimit: boolean;
  selectionLimit: number;
};
export function selectedEmailIds(input: Record<string, unknown>): string[] {
  const ids =
    input.ids !== undefined
      ? z.array(z.string().min(1).max(2048)).min(1).max(EMAIL_SELECTION_LIMIT).parse(input.ids)
      : [z.string().min(1).max(2048).parse(input.id)];
  return [...new Set(ids)];
}
