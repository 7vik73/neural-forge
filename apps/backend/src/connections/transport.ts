import { OperationError } from '@forge/contracts';

export async function providerFetch(url: string, init: RequestInit = {}) {
  let response: Response;
  try {
    response = await fetch(url, { ...init, signal: init.signal ?? AbortSignal.timeout(30_000) });
  } catch {
    throw new OperationError(
      'The provider connection ended before the result could be confirmed.',
      true,
      init.method !== undefined && init.method !== 'GET',
    );
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new OperationError(
      `The provider returned HTTP ${response.status}. Check your account permissions.`,
      response.status === 429 || response.status >= 500,
      false,
      Number(response.headers.get('retry-after') || 0) * 1000,
    );
  }
  if (response.status === 204 || response.headers.get('content-length') === '0') return {};
  try {
    const text = await response.text();
    return text.trim() ? JSON.parse(text) : {};
  } catch {
    throw new OperationError(
      'The provider response ended before the result could be confirmed.',
      true,
      !!init.method && !['GET', 'HEAD', 'OPTIONS'].includes(init.method),
    );
  }
}
