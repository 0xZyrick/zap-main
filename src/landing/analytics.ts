/** PostHog for the landing page: page view, section views, scroll depth and every CTA.
 *
 *  Setup: `VITE_POSTHOG_KEY` (or `VITE_POSTHOG_PROJECT_TOKEN` — the name the PostHog wizard uses)
 *  (+ optional `VITE_POSTHOG_HOST`) in the environment. Without a key the SDK is never downloaded
 *  and everything below is a no-op, so the page stays fully functional in demo/local builds.
 *
 *  Events (the other half of the funnel lives in src/app/analytics.ts):
 *  - `landing_view`      one per load (referrer, device class)
 *  - `section_view`      hero / how / clubs / shots / league / faq entered
 *  - `scroll_depth`      25 / 50 / 75 / 100 % of the page
 *  - `cta_click`         any play CTA (`where`: nav, hero, hero-see, ticket, league, final…)
 *  - `club_card_click`   a club card was tapped (`club`)
 *  - `faq_open`          a question was expanded (`q`)
 */
type PostHog = typeof import('posthog-js')['posthog'];
type Props = Record<string, string | number | boolean>;

const KEY = import.meta.env.VITE_POSTHOG_KEY ?? import.meta.env.VITE_POSTHOG_PROJECT_TOKEN ?? '';
let ph: PostHog | null = null;
const queue: [string, Props | undefined][] = [];

if (!KEY) console.warn('[ZAP analytics] PostHog is disabled: set VITE_POSTHOG_KEY in the build environment and redeploy.');

if (KEY) {
  // Lazy: no key, no download. With a key the SDK streams in alongside the first paint.
  import('posthog-js').then(m => {
    try {
      m.posthog.init(KEY, {
        api_host: import.meta.env.VITE_POSTHOG_HOST ?? 'https://us.i.posthog.com',
        defaults: '2026-08-30', // PostHog's current recommended settings; the two explicit flags below still win
        capture_pageview: false, // `landing_view` is sent explicitly, with the properties we want
        autocapture: false, // named events only: every number in the dashboard is a decision
        persistence: 'localStorage+cookie',
      });
      ph = m.posthog;
      queue.splice(0).forEach(([e, p]) => ph!.capture(e, p ?? {}));
    } catch (e) { console.warn('PostHog did not start', e); queue.length = 0; }
  }).catch(e => { console.warn('PostHog SDK failed to load', e); queue.length = 0; });
}

/** Fire one named event. Extra properties are optional; events queue until the SDK is ready. */
export function track(event: string, props?: Props): void {
  if (!ph) { if (KEY) queue.push([event, props]); return; }
  try { ph.capture(event, props ?? {}); } catch { /* analytics must never break the page */ }
}

/** One `landing_view` per load. */
export function trackLandingView(): void {
  track('landing_view', {
    referrer: document.referrer || 'direct',
    device: matchMedia('(max-width: 760px)').matches ? 'mobile' : 'desktop',
  });
}

/** Scroll depth, sent once per threshold. */
export function trackScrollDepth(): void {
  const seen = new Set<number>();
  addEventListener('scroll', () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    if (max <= 0) return;
    const pct = Math.round((scrollY / max) * 100);
    for (const step of [25, 50, 75, 100]) if (pct >= step && !seen.has(step)) { seen.add(step); track('scroll_depth', { pct: step }); }
  }, { passive: true });
}

/** Reveal sections as they enter the viewport and send one `section_view` each.
 *  Any intersection triggers (threshold 0), so very tall sections fire too. */
export function watchSections(onEnter: (id: string) => void): void {
  const io = new IntersectionObserver(entries => {
    for (const e of entries) if (e.isIntersecting) {
      io.unobserve(e.target);
      const id = e.target.id;
      onEnter(id);
      e.target.classList.add('in');
    }
  }, { rootMargin: '0px 0px -10% 0px', threshold: 0 });
  document.querySelectorAll('[data-sec]').forEach(el => io.observe(el));
}
