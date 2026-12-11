/** Cold-start warmup: ping the sleeping services the moment any ZAP frontend loads.
 *
 *  The wallet gateway and the bot service sleep when idle and take about a minute to wake. A
 *  sleeping service would make the first sign-in feel broken, so the page pings both `/health`
 *  endpoints as it starts. By the time the player has signed in and picked a club, they are awake.
 *
 *  - `VITE_GATEWAY_URL` may carry a versioned base (`…/v1`), which is stripped: we only want the host.
 *  - `mode: 'no-cors'` keeps this fire-and-forget: the ping works from any origin and the response
 *    body is never read, so health endpoints need no CORS headers for this.
 *  - Both fetches are best effort: a failed ping just means the service wakes on first use instead.
 *
 *  Env (see .env.example): `VITE_GATEWAY_URL`, `VITE_BOT_URL`. With neither set this does nothing,
 *  so local development and demo builds stay silent. Call once per page load, as early as possible.
 */
export function warmServices(): void {
  const gw = String(import.meta.env.VITE_GATEWAY_URL ?? '').replace(/\/v1\/.*$/, '');
  for (const u of [gw, import.meta.env.VITE_BOT_URL]) if (u) fetch(u + '/health', { mode: 'no-cors' }).catch(() => {});
}
