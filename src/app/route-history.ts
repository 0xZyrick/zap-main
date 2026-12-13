export function routeHistoryUrl(
  current: Pick<Location, 'pathname' | 'search' | 'hash'>,
  fallback: string,
): string {
  if (!new URLSearchParams(current.search).has('privy_oauth_code')) return fallback;
  return `${current.pathname}${current.search}${current.hash}`;
}
