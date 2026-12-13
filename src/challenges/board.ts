/** The challenge board (/daily, /challenge/[slug] — Vercel rewrites to this page).
 *
 *  No scenario given: the coach's clipboard — today's challenge pinned on top, the rest of the
 *  scenarios on the board below. A ?c=slug shows that one scenario first. Every PLAY button hands
 *  off to the app shell (app.html?challenge=slug), which launches the match without any sign-in.
 *  The styling takes its cue from a coach's tactics clipboard (cards, tags, seal dots) — an
 *  original take, not a copy of any reference. */
import './board.css';
import { SCENARIOS, bySlug, dailyScenario, dailyIndex, type Scenario } from './scenarios';
import { crest } from '../hud/crest';
import { clubById, opponentKit } from '../data/ecosystems';
import { track } from '../app/analytics';

const q = new URLSearchParams(location.search);
const pathSlug = location.pathname.match(/^\/challenge\/([^/]+)\/?$/)?.[1];
const focusSlug = q.get('c') ?? pathSlug;
const focus = focusSlug ? bySlug(focusSlug) : null;
const today = dailyScenario();

const seal = (n: number, total = 3) => `<span class="seal" title="Difficulty ${n} of ${total}">${'●'.repeat(n)}${'○'.repeat(total - n)}</span>`;
const tags = (s: Scenario) => `<span class="tag f">${s.formation}</span><span class="tag p">${s.pace}</span><span class="tag t">${s.turns} reads</span>`;

const card = (s: Scenario, i: number, featured = false) => {
  const e = clubById(s.opponent), oc = opponentKit(e, '#1E6BFF');
  const rotate = ((i * 47) % 5) - 2; // a hand-pinned feel: each card sits a touch off-square
  return `<article class="sc ${featured ? 'featured' : ''}" style="--oc:${oc};--rot:${rotate * 0.4}deg">
    <div class="pin"></div>
    <header><span class="no">SCENARIO ${String(i + 1).padStart(2, '0')}</span>${seal(s.stars)}</header>
    <h3>${s.title}</h3><p class="tl">${s.tagline}</p>
    <p class="brief">${s.brief}</p>
    <div class="chips">${tags(s)}</div>
    <div class="setup"><div class="fact"><b>${s.start.minute}'</b><span>Minute</span></div><div class="fact"><b>${s.start.you}–${s.start.them}</b><span>Score</span></div><div class="fact"><b>${crest({ name: e.name, code: e.code, color: oc, shape: e.shape }, 22)} ${e.code}</b><span>Opponent</span></div></div>
    <div class="win"><span>WIN CONDITION</span><b>${s.win.label}</b></div>
    ${s.sponsor ? `<div class="sp">${s.sponsor.badge ? `<img src="${s.sponsor.badge}" alt="">` : ''}<b>${s.sponsor.name}</b><span>${s.sponsor.tagline}</span></div>` : ''}
    <a class="btn play" href="/app.html?challenge=${s.slug}&from=${featured ? 'daily' : 'board'}" data-slug="${s.slug}">PLAY CHALLENGE</a>
  </article>`;
};

const board = document.getElementById('board')!;
board.innerHTML = `
<header class="top"><span class="brand">ZAP</span><span class="ttl">CHALLENGE BOARD</span><a class="btn ghost sm" href="/landing.html">Play the league</a></header>
${focus ? `<section class="hero-focus"><span class="kick">Challenge link</span><h1>${focus.title}</h1><p>${focus.tagline}</p></section>${card(focus, SCENARIOS.indexOf(focus), true)}` : `
<section class="hero-focus"><span class="kick">TODAY'S CHALLENGE · MATCHDAY ${String(dailyIndex() + 1).padStart(2, '0')}</span><h1>${today.title}</h1><p>${today.tagline}</p></section>
${card(today, SCENARIOS.indexOf(today), true)}`}
<h2 class="sub">The full board</h2>
<section class="grid">${SCENARIOS.map((s, i) => card(s, i)).join('')}</section>
<footer class="foot"><p>Three to six reads each. No sign-in, no season, no leaderboard — every challenge stands on its own.</p><p>ZAP FC · PLAY · PLAN · WIN</p></footer>`;

board.querySelectorAll<HTMLAnchorElement>('.btn.play').forEach(a => a.addEventListener('click', () => track('cta_click', { where: 'challenge_play', slug: a.dataset.slug ?? '' })));
if (focus) track('challenge_link_opened', { slug: focus.slug, from: q.get('from') ?? 'link' });
