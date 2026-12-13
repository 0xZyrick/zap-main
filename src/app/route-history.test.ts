import { describe, expect, it } from 'vitest';
import { routeHistoryUrl } from './route-history';

describe('routeHistoryUrl', () => {
  it('preserves Privy callback parameters until the OAuth code is exchanged', () => {
    expect(routeHistoryUrl({
      pathname: '/play',
      search: '?privy_oauth_code=code&privy_oauth_state=state',
      hash: '#play',
    }, '/play')).toBe('/play?privy_oauth_code=code&privy_oauth_state=state#play');
  });

  it('uses the clean app route for ordinary navigation', () => {
    expect(routeHistoryUrl({ pathname: '/play', search: '?tab=club', hash: '' }, '/play')).toBe('/play');
  });
});
