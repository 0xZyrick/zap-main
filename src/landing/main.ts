/** ZAP landing page: mounts the in-game art (crests) into the static markup, wires the
 *  interactions and starts analytics + the cold-start warmup.
 *
 *  Everything visual here comes from the game's own modules — crest.ts for the eight club
 *  emblems, the same wordmark and board textures the app uses — so the landing and the game
 *  stay one identity (BRAND.md: one identity, different environments).
 */
import '../vercel-analytics';
import './landing.css';
import { crest } from '../hud/crest';
import { ECOSYSTEMS } from '../data/ecosystems';
import { warmServices } from '../chain/warmup';
import { track, trackLandingView, trackScrollDepth, watchSections } from './analytics';

/* ---------- in-game art: club emblems into the hero ticket ---------- */
document.querySelectorAll<HTMLElement>('.crest-slot').forEach(el => {
  const c = ECOSYSTEMS.find(e => e.id === el.dataset.club);
  if (c) el.innerHTML = crest(c, Number(el.dataset.size ?? 48));
});

/* ---------- the club grid: crest on its own colour tile, like the lobby ---------- */
const grid = document.getElementById('clubGrid');
if (grid) {
  grid.innerHTML = ECOSYSTEMS.map(c => `
    <a class="club-card" href="/app.html" data-club="${c.id}" style="--c:${c.color};--ink:${'#0B1428'}" aria-label="Play as ${c.name}">
      <span class="tile">${crest(c, 64)}</span>
      <b>${c.name}</b>
      <small>${c.identity}</small>
      <i class="bolt"></i>
    </a>`).join('');
  grid.querySelectorAll<HTMLAnchorElement>('.club-card').forEach(a => a.addEventListener('click', () => track('club_card_click', { club: a.dataset.club ?? '' })));
}

/* ---------- CTA tracking: every data-cta link is a funnel step ---------- */
document.querySelectorAll<HTMLAnchorElement>('[data-cta]').forEach(a => a.addEventListener('click', () => track('cta_click', { where: a.getAttribute('data-cta') ?? '' })));

/* ---------- FAQ accordions ---------- */
document.querySelectorAll<HTMLDetailsElement>('.faq-list details').forEach(d =>
  d.addEventListener('toggle', () => { if (d.open) track('faq_open', { q: d.querySelector('summary')?.textContent?.trim() ?? '' }); }));

/* ---------- nav: solid once the hero scrolls away ---------- */
const top = document.getElementById('top');
const solid = () => top?.classList.toggle('solid', scrollY > 40);
addEventListener('scroll', solid, { passive: true }); solid();

/* ---------- reveal + analytics ---------- */
watchSections(id => track('section_view', { section: id }));
trackScrollDepth();
trackLandingView();

/* ---------- cold start: wake the gateway and bot services now ---------- */
warmServices();
