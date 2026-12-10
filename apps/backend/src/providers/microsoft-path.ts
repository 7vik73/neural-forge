export function microsoftMessagePath(url: string) {
  const parsed = new URL(url, 'https://graph.microsoft.com/v1.0/');
  if (parsed.origin !== 'https://graph.microsoft.com' || !parsed.pathname.startsWith('/v1.0/me/'))
    throw new Error('The email provider returned an invalid page.');
  return parsed.pathname.slice('/v1.0/'.length) + parsed.search;
}
