/** The /vs page: whoever opens a shared match link sees the result snapshot from the link payload
 *  alone — no backend, no account. The payload carries club ids, score, verdict and the two signals;
 *  this page resolves the crests, renders the high-contrast card and tracks challenge_link_opened.
 *
 *  Served at /vs/[id] (Vercel rewrite) and at /vs.html?id=…&d=… everywhere else. */
import './vs.css';
import { crest, type Club } from '../hud/crest';
import { ECOSYSTEMS, clubById, opponentKit, type LeagueClub } from '../data/ecosystems';
import { cardFromPayload, copyLink } from '../app/share';
import { bySlug, sponsorChip } from '../challenges/scenarios';
import { track } from '../app/analytics';

const q = new URLSearchParams(location.search);
/** Path form /vs/<id> (pretty link) or ?id= (direct file). */
const pathId = /^\/vs\/([^/?#]+)/.exec(location.pathname)?.[1] ?? '';
const id = q.get('id') ?? (pathId ? decodeURIComponent(pathId) : '');

const lum = (h: string) => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); return 0.299 * r + 0.587 * g + 0.114 * b; };
const chip = (c: Club) => `<span class="crest">${crest({ ...c, color: lum(c.color) > 200 ? '#101C38' : c.color }, 84)}</span>`;

const root = document.getElementById('card')!;
const payload = q.get('d');
if (!payload) {
  root.innerHTML = `<div class="empty"><span class="kicker">ZAP · MATCH REPORT</span><h2>That card did not make it here</h2><p>Ask for a fresh link, or start your own run.</p><a class="btn" href="/landing.html">Play ZAP FC</a></div>`;
} else {
  try {
    // The payload's club ids are authoritative; the objects passed in are just the decode scaffold.
    const raw = cardFromPayload(payload, ECOSYSTEMS[0], ECOSYSTEMS[0]);
    const c = clubById(raw.club.id), e = clubById(raw.opp.id), oc = opponentKit(e, c.color), d = { ...raw, club: c as LeagueClub, opp: e };
    const pct = d.readsTotal ? Math.round((d.readsWon / d.readsTotal) * 100) : 0;
    const verdict = d.challenge ? (d.challenge.won ? 'won' : 'lost') : d.you > d.them ? 'won' : d.you < d.them ? 'lost' : 'draw';
    const sc = d.challenge?.slug ? bySlug(d.challenge.slug) : null;
    root.innerHTML = `<article class="poster">
      <header class="mast"><span class="brand">ZAP</span><span class="kr">MATCH REPORT · STARKNET LEAGUE</span><span class="ft">${d.kicker.toUpperCase()}</span></header>
      <h1>${d.headline.toUpperCase()}</h1>${d.sub ? `<p class="sub">${d.sub}</p>` : ''}
      <div class="score"><div class="side">${chip(c)}<b>${c.name}</b></div><div class="num ${verdict}">${d.you}–${d.them}</div><div class="side">${chip({ name: e.name, code: e.code, color: oc, shape: e.shape })}<b>${e.name}</b></div></div>
      <div class="stats"><div><b>${d.readsWon}/${d.readsTotal}</b><span>READS WON (${pct}%)</span></div><div><b>+${d.momentumPeak}%</b><span>MOMENTUM PEAK</span></div></div>
      <div class="fine">${d.formation ? `${d.formation.toUpperCase()} · ` : ''}${sc ? sc.title.toUpperCase() : 'STARKNET LEAGUE'}${d.keyRead ? ` · KEY READ: ${d.keyRead.toUpperCase()}` : ''}</div>
      ${sponsorChip(sc?.sponsor)}
      <div class="dare"><b>DARE A FRIEND: BEAT MY TACTICS</b><a class="btn lime" href="/landing.html">${sc ? 'PLAY THIS CHALLENGE' : 'TAKE THEM ON'}</a></div>
      <footer class="foot"><span>ZAP FC · PLAY · PLAN · WIN</span><span class="id">#${(d.matchId || id).slice(-10).toUpperCase()}</span></footer>
    </article>
    <div class="actions"><button class="btn ghost" id="copy">Copy link</button><button class="btn ghost" id="share">Share</button></div>`;
    root.querySelector('#copy')!.addEventListener('click', () => void copyLink(location.href));
    root.querySelector('#share')!.addEventListener('click', async () => {
      const data = { title: 'ZAP FC · Match report', text: d.headline, url: location.href };
      if (navigator.share) { await navigator.share(data).catch(() => null); return; }
      await copyLink(location.href);
    });
    track('challenge_link_opened', { slug: d.challenge?.slug ?? '', from: 'vs' });
  } catch {
    root.innerHTML = `<div class="empty"><span class="kicker">ZAP · MATCH REPORT</span><h2>That link was cut off</h2><p>The card travels inside the link — copy it whole and try again.</p><a class="btn" href="/landing.html">Play ZAP FC</a></div>`;
  }
}
