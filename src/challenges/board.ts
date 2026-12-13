/** The challenge board (/daily, /challenge/[slug] — Vercel rewrites to this page).
 *
 *  No scenario given: the coach's clipboard — today's challenge pinned on top, the rest of the
 *  scenarios on the board below. A ?c=slug shows that one scenario first. Every PLAY button hands
 *  off to the app shell (/play/challenge/slug), which launches the match without any sign-in.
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

const card = (s: Scenario, i: number, featured = false) => {
  const e = clubById(s.opponent), oc = opponentKit(e, '#1E6BFF');
  return `<article class="mission-card ${featured ? 'featured' : ''}" style="--club:${oc}">
    <div class="card-top"><span>${featured ? 'FEATURED MISSION' : `MISSION ${String(i + 1).padStart(2, '0')}`}</span><span class="difficulty" aria-label="Difficulty ${s.stars} out of 3">${'●'.repeat(s.stars)}${'○'.repeat(3 - s.stars)}</span></div>
    <div class="card-title"><h2>${s.title}</h2><div class="opponent">${crest({ name: e.name, code: e.code, color: oc, shape: e.shape }, 34)}<span>${e.name}</span></div></div>
    <div class="objective"><span>Your mission</span><b>${s.win.label}</b></div>
    <div class="setup"><span><b>${s.start.minute}'</b> start</span><span class="score">${s.start.you}–${s.start.them}</span><span><b>${s.turns}</b> reads</span></div>
    ${s.sponsor ? `<div class="sponsor">${s.sponsor.name} challenge</div>` : ''}
    <a class="btn play" href="/play/challenge/${s.slug}" data-slug="${s.slug}">Start mission <span aria-hidden="true">→</span></a>
  </article>`;
};

const board = document.getElementById('board')!;
const active = focus ?? today, others = SCENARIOS.filter(s => s.slug !== active.slug);
board.innerHTML = `
<header class="top"><a class="brand" href="/daily" aria-label="ZAP Challenge Board">ZAP</a><span class="ttl">CHALLENGE BOARD</span><nav class="top-nav" aria-label="Primary navigation"><a class="btn ghost sm" href="/play">Play the league</a><a class="btn sm" href="#board-list">More missions</a></nav></header>
<section class="board-intro"><span>${focus ? 'SHARED MISSION' : `TODAY'S MISSION · MATCHDAY ${String(dailyIndex() + 1).padStart(2, '0')}`}</span><p>Meet the objective before full time.</p></section>
${card(active, SCENARIOS.indexOf(active), true)}
<section class="mission-list" id="board-list"><h2>More missions <span>${others.length}</span></h2><div class="grid">${others.map(s => card(s, SCENARIOS.indexOf(s))).join('')}</div></section>
<footer class="foot"><span>ZAP FC · PLAY · PLAN · WIN</span></footer>`;

board.querySelectorAll<HTMLAnchorElement>('.btn.play').forEach(a => a.addEventListener('click', () => track('cta_click', { where: 'challenge_play', slug: a.dataset.slug ?? '' })));
if (focus) track('challenge_link_opened', { slug: focus.slug, from: q.get('from') ?? 'link' });
