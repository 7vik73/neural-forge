import { OperationError } from '@forge/contracts';
export async function request(url: string, init: RequestInit, provider: string) {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      redirect: 'error',
      signal: init.signal ?? AbortSignal.timeout(300_000),
    });
  } catch (error) {
    if (init.signal?.aborted) throw new Error('AI request cancelled.');
    throw new OperationError(
      `${provider} could not be reached. Check the connection and try again.`,
      true,
    );
  }
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    let reason = String(detail?.error?.message || '')
      .replace(/AIza[\w-]+/g, '[redacted]')
      .slice(0, 350);
    const headers = new Headers(init.headers);
    for (const name of ['x-goog-api-key', 'authorization']) {
      const secret = headers.get(name);
      if (secret) reason = reason.split(secret).join('[redacted]');
    }
    const delay = response.headers.get('retry-after');
    const retryAfterMs = delay
      ? /^\d+(\.\d+)?$/.test(delay)
        ? Number(delay) * 1000
        : Math.max(0, Date.parse(delay) - Date.now())
      : undefined;
    throw new OperationError(
      response.status === 429
        ? `${provider} quota or rate limit reached. Check your project limits; no other provider was used.`
        : response.status === 401 || response.status === 403
          ? `${provider} rejected this connection. Check its API key and permissions.`
          : `${provider} returned HTTP ${response.status}.${reason ? ` ${reason}` : ' Check the connection and selected model.'}`,
      response.status === 429 || response.status >= 500,
      false,
      retryAfterMs,
    );
  }
  return response.json();
}
