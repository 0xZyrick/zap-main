/** PostHog for the game app: one init, a few named funnel events, no framework needed.
 *
 *  Setup: put `VITE_POSTHOG_KEY` (or `VITE_POSTHOG_PROJECT_TOKEN` — the name the PostHog wizard
 *  uses) and optionally `VITE_POSTHOG_HOST` in .env / your deploy environment. Without a key the
 *  SDK is never downloaded and every call below is a no-op, so demo and local builds stay clean.
 *
 *  Events (the landing → game funnel, see src/landing/analytics.ts for the landing half):
 *  - `app_open`              every load of the game shell
 *  - `free_play_click`       free play tapped from the lobby
 *  - `sign_in_started`       the season-pass sign-in sheet opened
 *  - `sign_in_completed`     Google / email code sign-in finished
 *  - `club_picked`           the player locked in a league club (`club` property)
 *  - `kickoff_click`         Kick off tapped, match loading starts
 *  - `match_started`         the match actually went live (`mode`, `opponent`, `formation`)
 *  - `turn_committed`        every read the player commits (`read`, `carried`, `turn`)
 *  - `match_completed`       full time in ANY mode: league, free play, challenge (`outcome`, `reads_won`)
 *  - `full_time`             full time of a league result only (kept for funnel continuity)
 *  - `share_clicked`         match card shared or link copied (`where`, `kind`)
 *  - `challenge_link_opened` a /vs card or a challenge link was opened (`slug`, `from`)
 *  - `starknet_tx`           one on-chain write confirmed (`kind` start_match | settle_match, `tx`)
 *
 *  The match runs in an iframe (/match): `turn_committed` rides postMessage to the shell, which
 *  tracks it once here — standalone match runs (dev/testing) track directly, never both. */
type PostHog = typeof import('posthog-js')['posthog'];
type Props = Record<string, string | number | boolean>;
type Command =
  | { type: 'capture'; event: string; props?: Props }
  | { type: 'identify'; userId: string }
  | { type: 'reset' };

const KEY = import.meta.env.VITE_POSTHOG_KEY ?? import.meta.env.VITE_POSTHOG_PROJECT_TOKEN ?? '';
let ph: PostHog | null = null;
const queue: Command[] = [];

function send(command: Command): void {
  if (!ph) { if (KEY) queue.push(command); return; }
  try {
    if (command.type === 'capture') ph.capture(command.event, command.props ?? {});
    else if (command.type === 'identify') ph.identify(command.userId);
    else ph.reset();
  } catch (e) {
    if (command.type !== 'capture') console.warn(`[ZAP analytics] PostHog ${command.type} failed`, e);
  }
}

if (!KEY) console.warn('[ZAP analytics] PostHog is disabled: set VITE_POSTHOG_KEY in the build environment and redeploy.');

if (KEY) {
  // Lazy: no key, no download. With a key the SDK streams in alongside the first paint.
  import('posthog-js').then(m => {
    try {
      m.posthog.init(KEY, {
        api_host: import.meta.env.VITE_POSTHOG_HOST ?? 'https://us.i.posthog.com',
        defaults: '2026-08-30', // PostHog's current recommended settings; the two explicit flags below still win
        capture_pageview: 'history_change',
        autocapture: false, // the app is a game shell; named events only, no noise
        person_profiles: 'always',
        persistence: 'localStorage+cookie',
      });
      ph = m.posthog;
      queue.splice(0).forEach(send);
    } catch (e) { console.warn('PostHog did not start', e); queue.length = 0; }
  }).catch(e => { console.warn('PostHog SDK failed to load', e); queue.length = 0; });
}

/** Fire one named event. Extra properties are optional; events queue until the SDK is ready. */
export function track(event: string, props?: Props): void {
  send({ type: 'capture', event, props });
}

/** Link anonymous activity to a signed-in account using its opaque provider ID. */
export function identifyUser(userId: string): void {
  if (userId) send({ type: 'identify', userId });
}

/** Start a fresh anonymous identity after sign-out. */
export function resetIdentity(): void {
  send({ type: 'reset' });
}

/** One `app_open` per load, tagged with whether a season is already under way. Reads the save store
 *  (`zap.league`, see store.ts) directly so analytics stays decoupled from game state. */
export function trackAppOpen(): void {
  const s = ((): { club: string | null; matchday: number } => {
    try {
      const v = JSON.parse(localStorage.getItem('zap.league') ?? '{}');
      return { club: v.club ?? null, matchday: (v.season?.rounds?.length ?? 0) + 1 };
    } catch { return { club: null, matchday: 1 }; }
  })();
  track('app_open', { has_club: !!s.club, club: s.club ?? '', matchday: s.matchday });
}
