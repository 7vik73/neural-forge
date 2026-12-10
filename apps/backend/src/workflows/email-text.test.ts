import { expect, it } from 'vitest';
import { gmailMessage } from './operations.js';
it('retrieves the full HTML-only email instead of its truncated snippet', () => {
  const body = '<p>Full &amp; complete email</p><p>Second paragraph</p><script>hidden()</script>';
  expect(
    gmailMessage({
      id: 'email',
      snippet: 'Truncated',
      payload: { mimeType: 'text/html', body: { data: Buffer.from(body).toString('base64url') } },
    }).text,
  ).toBe('Full & complete email\nSecond paragraph');
});
