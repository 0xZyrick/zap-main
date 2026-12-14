import './app.css';
import { pitchFull, trophy } from '../kit/art';
import { ECOSYSTEMS, clubById, opponentKit, type LeagueClub } from '../data/ecosystems';
import { ROUNDS, commentary, opponentOf, ordinal, playRound, positionOf, schedule, table, type Row } from '../league/season';
import { initAudio, refreshAudio, setInMatch } from './audio';
import { shareCard, shareMatchCard, drawMatchCard, downloadMatchCard, copyLink, shareUrl, type CardData, type MatchCardData } from './share';
import { FORMATIONS } from '../rules2/formations';
import type { FormationId } from '../rules2/types';
import { compareReads } from '../hud/compare';
import { readName } from '../hud/diagrams';
import type { Club } from '../hud/crest';
import { load, update, reset, nextSeason } from './store';
import { awardMatch, coinBalance, dailyChallengeRewardId, type CoinReward } from './rewards';
import { $, crest, icon, lum, onColour, shirt, toast } from './ui';
import { wordmark, WORDMARK_LIGHT } from './wordmark';
import { settleMatch, shortTx, useSettler, type SettleInput } from '../chain/settle';
import * as account from '../chain/account';
import { CHAIN, FORMATION_IDX } from '../chain/config';
import * as chain from '../chain/wallet';
import { warmServices } from '../chain/warmup';
import { identifyUser, resetIdentity, track, trackAppOpen } from './analytics';
import { routeHistoryUrl } from './route-history';
import { bySlug, dailyScenario, sponsorFor, type Scenario } from '../challenges/scenarios';
import type { Result } from './store';
import { FREE_MATCHES, clock, left, readFree, refillIn, scoreFree, spendFree } from './free';

type Route = 'home' | 'play' | 'club' | 'ranks' | 'formation' | 'versus' | 'match' | 'free' | 'challenge';
const TABS: Route[] = ['home', 'play', 'club', 'ranks'], FLOW: Route[] = ['formation', 'versus', 'match', 'free', 'challenge'], N = ECOSYSTEMS.length;
const COMMUNITY = 'Community-made game. Not affiliated with or endorsed by the projects named.';
const root = $('#app'), q = new URLSearchParams(location.search);
if (q.has('reset')) reset();
let route: Route = 'home', host: HTMLElement | null = null, frame: HTMLIFrameElement | null = null, kicking = false;
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}
let installPrompt: InstallPromptEvent | null = null;
const installedStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e as InstallPromptEvent; });
window.addEventListener('appinstalled', () => { installPrompt = null; toast('ZAP added to your home screen'); });
async function installApp(): Promise<void> {
  if (installedStandalone()) { toast('ZAP is already installed'); return; }
  if (installPrompt) {
    const prompt = installPrompt; installPrompt = null;
    await prompt.prompt();
    const choice = await prompt.userChoice;
    if (choice.outcome === 'accepted') toast('ZAP added to your home screen');
    return;
  }
  if (/iphone|ipad|ipod/i.test(navigator.userAgent)) toast('Tap Share, then “Add to Home Screen”');
  else toast('Open your browser menu and choose Install app or Add to Home Screen');
}
/** Which free match is on (0 or 1), or null for a league match. */
let freeNow: number | null = null;
/** A config-driven challenge (`/play/challenge/slug`, shared from the board): no league writes, no free-play meter. */
const challengePathSlug = location.pathname.match(/^\/play\/challenge\/([^/]+)\/?$/)?.[1] ?? null;
let challengeNow: Scenario | null = q.has('challenge') ? bySlug(q.get('challenge')) : bySlug(challengePathSlug);
let activeDailyRewardId: string | null = null;
let activeRewardUserId: string | null = null, rewardSyncGeneration = 0;
/** A season pass holder has the league; everyone else sees the home overlay. A demo pass stops counting once real keys exist. */
const holder = () => { const p = load().pass; return !!p && (account.demo || !p.demo); };
/** On-chain play: league matches of a signed-in pass holder whose Privy wallet exists. Free play and demo mode never touch the chain. */
const chainReady = () => CHAIN.enabled && !account.demo && holder() && !!load().pass?.address;
/** With the chain on, the result card's "Recorded" badge is the real settle_match (a few spaced attempts), not the stand-in. */
if (CHAIN.enabled) useSettler(async () => ({ tx: await chain.settleWithRetries() }));
const devSettle = q.has('chainslow') || q.has('chainfail');

const me = (): LeagueClub => clubById(load().club);
const round = () => load().season.rounds.length;
const done = () => round() >= ROUNDS;
const seasonNo = () => String(load().season.no).padStart(2, '0');
const appPath = () => challengeNow ? `/play/challenge/${encodeURIComponent(challengeNow.slug)}` : '/play';
const validRoute = (r: unknown): r is Route => typeof r === 'string' && [...TABS, ...FLOW].includes(r as Route);
function saveRoute(r: Route, push: boolean): void {
  const entry = { route: r };
  if (push) history.pushState(entry, '', appPath());
  else history.replaceState(entry, '', routeHistoryUrl(location, appPath()));
}
/** The club you face in a round (clamped to the last one once the season is over). */
const rivalIn = (r = Math.min(round(), ROUNDS - 1)): LeagueClub => opponentOf(load().season.seed, r, me().id);
const asOpp = (e: LeagueClub, y = me().color): Club => ({ name: e.name, code: e.code, color: opponentKit(e, y), shape: e.shape });
/** Crest on a tile of its own colour: swap the outer colour so the shape still reads. */
const crestOn = (c: Club, bg: string, size: number) => crest(Math.abs(parseInt(c.color.slice(1), 16) - parseInt(bg.slice(1), 16)) < 0x180000 && c.color.toLowerCase() === bg.toLowerCase() ? { ...c, color: onColour(bg) } : c, size);
/** Light club colours would vanish on the paper result card, so use a mid grey there. */
const onPaper = (c: Club): Club => (lum(c.color) > 190 ? { ...c, color: '#6B6F78' } : c);
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/* ---------- routing ---------- */
function go(r: Route, push = FLOW.includes(r)): void { route = r; saveRoute(r, push); render(); }
window.addEventListener('popstate', () => {
  const legacy = location.hash.slice(1);
  const r = validRoute(history.state?.route) ? history.state.route : validRoute(legacy) ? legacy : challengeNow ? 'challenge' : 'home';
  if (route === 'match' || kicking) leaveMatch();
  route = TABS.includes(r) || (r === 'free' && !holder()) || r === 'challenge' ? r : 'home'; render();
});
function leaveMatch(): void { host?.remove(); host = frame = null; kicking = false; mcard = null; setInMatch(false); document.querySelector('.result')?.remove(); }

function render(): void {
  if (route === 'match') return;
  root.querySelectorAll('.shell').forEach(e => e.remove());
  if (route === 'challenge' && challengeNow) return void root.prepend(screen(challengeScreen(), 'challenge'));
  if (!holder() || !load().club) {
    if (route === 'free' && !holder() && (kicking || left(readFree()) > 0)) return void root.prepend(screen(freeVersus(), 'versus'));
    route = 'home'; return void root.prepend(screen(lobby(), 'home'));
  }
  if (route === 'free') route = 'home';
  if (route === 'formation') return void (root.prepend(screen(formationScreen(), 'formation')), paintFormation(false));
  if (route === 'versus') return void root.prepend(screen(versusScreen(), 'versus'));
  root.prepend(hub());
}
const screen = (html: string, env = 'home'): HTMLElement => { const d = document.createElement('div'); d.className = 'shell'; d.dataset.env = env; d.innerHTML = html; return d; };

/* ---------- hub ---------- */
function hub(): HTMLElement {
  const c = load().club ? me() : null, tabs: [Route, string, keyof typeof import('./ui').ICON][] = [['home', 'Home', 'home'], ['play', 'Play', 'play'], ['club', 'Club', 'club'], ['ranks', 'Table', 'ranks']];
  const body = { home, play, club, ranks, formation: () => '', versus: () => '', match: () => '', free: () => '', challenge: () => '' }[route](), sub = route === 'home' && c ? `<small>Season ${seasonNo()} · ${done() ? 'Complete' : `Matchday ${two(round() + 1)}`}</small>` : '';
  return screen(`<header class="top"><img class="brand" src="${WORDMARK_LIGHT}" alt="ZAP" draggable="false">${c ? crest(c, 40) : ''}<div class="nm">${c?.name ?? ''}${sub}</div>${coinPill()}<button class="gear" data-a="settings" aria-label="Settings">${icon('gear', 22)}</button></header>
    <main class="view">${body}</main>
    <nav class="tabs">${tabs.map(([r, l, i]) => `<button class="${r === route ? 'on' : ''}" data-a="tab" data-r="${r}">${icon(i)}<span>${l}</span></button>`).join('')}<div class="rail-foot">Play<i>•</i>Plan<i>•</i>Win</div></nav>`, route);
}

type Turn = SettleInput['turns'][number];
interface FullTime { you: number; them: number; stoppage: number; reads: { you: string[]; them: string[] }; turns: Turn[]; seed: number; early: boolean; chain?: boolean; goals?: { label: string; done: boolean }[]; scenario?: { slug: string; startYou: number; startThem: number; label: string; won: boolean } }
const outcome = (r: { you: number; them: number }) => (r.you > r.them ? 'w' : r.you < r.them ? 'l' : 'd');
const two = (n: number) => String(n).padStart(2, '0');

const outcomeOf = (r: { you: number; them: number }) => outcome(r);
const seasonResults = () => load().results.filter(r => r.season === load().season.no);
function visibleCoinBalance(save = load()): number {
  return coinBalance(visibleRewardLedger(save));
}
function visibleRewardLedger(save = load()): CoinReward[] {
  if (!save.rewardOwner) return mergeRewardLedgers(save.rewards, save.guestRewards ?? []);
  return activeRewardUserId === save.rewardOwner ? mergeRewardLedgers(save.rewards, save.guestRewards ?? []) : save.guestRewards ?? [];
}
function mergeRewardLedgers(remote: CoinReward[], local: CoinReward[]): CoinReward[] {
  const merged = new Map(remote.map(reward => [reward.id, reward]));
  for (const reward of local) if (!merged.has(reward.id)) merged.set(reward.id, reward);
  return [...merged.values()];
}
function refreshCoinViews(): void {
  const balance = visibleCoinBalance(), text = balance.toLocaleString();
  document.querySelectorAll('.coin-balance').forEach(el => {
    const number = el.querySelector('b'); if (number) number.textContent = text;
    el.setAttribute('aria-label', `${text} ZAP Coins`);
  });
  document.querySelectorAll('.coin-earned > span').forEach(el => { el.textContent = `Balance ${text}`; });
  document.querySelectorAll('.coin-record > div:first-child b').forEach(el => { el.textContent = text; });
  const completed = visibleRewardLedger().filter(reward => reward.kind === 'match').length;
  document.querySelectorAll('.coin-record > div:nth-child(2) b').forEach(el => { el.textContent = String(completed); });
}
async function syncCoinAccount(): Promise<void> {
  if (account.demo) return;
  const userId = await account.analyticsUserId();
  if (!userId) throw new Error('No signed-in Privy user was found');
  const generation = ++rewardSyncGeneration, saved = load();
  const accountClaims = saved.rewardOwner === userId ? saved.rewards : saved.rewardCaches?.[userId] ?? [];
  const guestClaims = saved.rewardOwner ? saved.guestRewards ?? [] : mergeRewardLedgers(saved.rewards, saved.guestRewards ?? []);
  const claims = mergeRewardLedgers(accountClaims, guestClaims);
  update(s => {
    if (s.rewardOwner && s.rewardOwner !== userId) {
      s.rewardCaches = { ...s.rewardCaches, [s.rewardOwner]: mergeRewardLedgers(s.rewardCaches?.[s.rewardOwner] ?? [], s.rewards) };
    } else if (!s.rewardOwner) {
      s.guestRewards = mergeRewardLedgers(s.rewards, s.guestRewards ?? []);
    }
    s.rewards = s.rewardOwner === userId ? s.rewards : s.rewardCaches?.[userId] ?? [];
    s.rewardOwner = userId;
  });
  activeRewardUserId = userId;
  refreshCoinViews();
  const remote = await account.syncCoinRewards(claims);
  if (generation !== rewardSyncGeneration || activeRewardUserId !== userId) return;
  update(s => {
    const local = s.rewardOwner === userId ? mergeRewardLedgers(s.rewards, s.guestRewards ?? []) : [];
    s.rewards = mergeRewardLedgers(remote, local);
    s.guestRewards = [];
    if (s.rewardCaches) {
      delete s.rewardCaches[userId];
      if (!Object.keys(s.rewardCaches).length) delete s.rewardCaches;
    }
    s.rewardOwner = userId;
  });
  refreshCoinViews();
}
function syncCoinAccountInBackground(): void {
  if (!activeRewardUserId) return;
  void syncCoinAccount().catch(error => {
    console.warn('[ZAP rewards] Cloud sync failed', error);
    toast('Coins are saved on this device. Cloud sync failed; it will retry.');
  });
}
function addMatchRewards(save: ReturnType<typeof load>, matchId: string, score: { you: number; them: number }, daily?: { id: string; cleared: boolean }): CoinReward[] {
  const accountLedger = !!activeRewardUserId && save.rewardOwner === activeRewardUserId;
  const guestLedger = !accountLedger && !!save.rewardOwner;
  const ledger = guestLedger ? save.guestRewards ?? [] : save.rewards;
  const result = awardMatch(ledger, matchId, score, daily);
  if (guestLedger) save.guestRewards = result.ledger;
  else save.rewards = result.ledger;
  return result.earned;
}
function creditMatchRewards(matchId: string, score: { you: number; them: number }, daily?: { id: string; cleared: boolean }): { earned: CoinReward[]; balance: number } {
  let earned: CoinReward[] = [];
  const saved = update(s => { earned = addMatchRewards(s, matchId, score, daily); });
  if (earned.length) syncCoinAccountInBackground();
  return { earned, balance: visibleCoinBalance(saved) };
}
function rewardNotice(earned: CoinReward[], balance: number): string {
  if (!earned.length) return '';
  const total = earned.reduce((sum, reward) => sum + reward.coins, 0);
  return `<div class="coin-earned" role="status"><img src="/brand/zap-coin.svg" alt="" draggable="false"><div><b>+${total} ZAP COINS</b><small>${earned.map(reward => `${reward.label} +${reward.coins}`).join(' · ')}</small></div><span>Balance ${balance.toLocaleString()}</span></div>`;
}
function coinPill(): string {
  const balance = visibleCoinBalance();
  return `<span class="coin-balance" aria-label="${balance} ZAP Coins"><img src="/brand/zap-coin.svg" alt="" draggable="false"><span><b>${balance.toLocaleString()}</b><small>ZAP COINS</small></span></span>`;
}
/** The two signals for the compact report: reads won and the peak momentum LEVEL (clamped like the engine's, so the % stays honest). */
export interface Sig { rw: number; rt: number; mp: number; kr?: string; late?: boolean }
function sigOf(d: FullTime): Sig {
  const t = d.turns, w = t.filter(x => x.w === 'you').length;
  let level = 0, peak = 0; for (const x of t) { level = Math.max(-5, Math.min(5, level + x.mo)); if (level > peak) peak = level; }
  const n: Record<string, number> = {}; d.reads.you.forEach(r => (n[r] = (n[r] ?? 0) + 1));
  const kr = Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0];
  const lastG = t.filter(x => x.g).at(-1);
  return { rw: w, rt: t.length, mp: Math.max(0, Math.min(100, Math.round((peak / 5) * 100))), kr, late: !!(lastG && lastG.g === 'you' && lastG.m >= 75) };
}
/** One sharp verdict line, derived only from real signals — the headline the hub and the card share. */
function verdictLine(you: number, them: number, sig?: Result['sig']): string {
  const rw = sig?.rw ?? 0, rt = Math.max(1, sig?.rt ?? 1), mp = sig?.mp ?? 0, late = !!sig?.late;
  if (you > them) {
    if (late && them === 0) return 'Late winner, clean sheet, all three';
    if (late) return 'Late breakthrough seals it';
    if (mp >= 60 && rw >= rt * 0.6) return 'Rode the momentum all night';
    if (them === 0) return 'Shut them out for the win';
    if (you - them >= 2) return 'Ran away with it';
    return 'Held firm under pressure';
  }
  if (you === them) return mp >= 60 ? 'Held firm under pressure' : 'Shared the spoils';
  if (late) return 'Gutted at the death';
  if (you === 0) return 'Shut out on the night';
  return them - you >= 2 ? 'A night to forget' : 'Not our night';
}
/** League table. `short` shows your neighbourhood only. */
function standings(rows: Row[], short = false): string {
  const mine = me().id, at = rows.findIndex(r => r.id === mine), from = short ? Math.max(0, Math.min(at - 1, rows.length - 3)) : 0, list = short ? rows.slice(from, from + 3) : rows;
  return `<table class="lg"><thead><tr><th>#</th><th class="c">Club</th>${short ? '' : '<th>P</th><th>W</th><th>D</th><th>L</th><th>GD</th>'}<th>Pts</th></tr></thead><tbody>${list.map((r, k) => { const c = clubById(r.id), gd = r.gf - r.ga;
    return `<tr class="${r.id === mine ? 'me' : ''}"><td>${from + k + 1}</td><td class="c">${crest(c, 22)}<span>${c.name}</span></td>${short ? '' : `<td>${r.p}</td><td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td>${gd > 0 ? '+' : ''}${gd}</td>`}<td><b>${r.pts}</b></td></tr>`; }).join('')}</tbody></table>`;
}
function home(): string {
  const s = load(), c = me(), r = Math.min(round(), ROUNDS - 1), e = rivalIn(), o = asOpp(e), over = done(), rows = table(s.season.rounds), pos = positionOf(rows, c.id), mine = rows[pos - 1], last = seasonResults().at(-1);
  const side = (club: Club, who: string, cls: string) => `<div class="fx-side ${cls}">${crest(club, 92)}<b>${club.name}</b><span>${who}</span></div>`;
  const recent = seasonResults().slice(-5), form = Array.from({ length: 5 }, (_, k) => { const x = recent[k]; return x ? `<i class="${outcomeOf(x)}" title="${x.opp} ${x.you}-${x.them}">${outcome(x).toUpperCase()}<small>${x.you}–${x.them}</small></i>` : '<i></i>'; }).join('');
  const champ = clubById(rows[0].id);
  return `<div class="home">
  <section class="hero">
    <div class="scene" style="--c1:${c.color};--c2:${o.color}"></div>
    <article class="fixture">
      <header><span class="kicker">${over ? 'Season complete' : `Matchday ${two(r + 1)}`}</span><span>Starknet League · ${r + 1} of ${ROUNDS}</span></header>
      <div class="fx-split">
        <div class="bg a tx-mesh cut-l" style="--c:${c.color}"></div><div class="bg b tx-mesh cut-r" style="--c:${o.color}"></div>
        <div class="fx-row">${side(c, 'You', 'a')}<div class="fx-v">vs</div>${side(o, over ? 'Last opponent' : e.identity, 'b')}</div>
      </div>
      <div class="perf"><i></i><i></i></div>
      <footer class="tx-paper"><div class="fx-info"><b>${over ? `You finished ${ordinal(pos)}` : round() ? `${ordinal(pos)} · ${mine.pts} pts` : 'Opening day'}</b><span>${over ? `Champions: ${champ.name}` : `${s.form} · ${FORMATIONS[s.form].identity}`}</span></div>
        <div class="fixture-actions"><button class="btn play" data-a="${over ? 'summary' : 'next'}">${over ? 'Season card' : 'Play match'}</button></div></footer>
    </article>
    <button class="challenge-entry" data-a="daily"><span class="challenge-mark" aria-hidden="true">✦</span><span class="challenge-copy"><b>Challenges</b><small>Quick missions, separate from your season</small></span><span class="challenge-arrow" aria-hidden="true">→</span></button>
  </section>
  <div class="side-col">
    <section class="pnl"><div class="h2">Table <small>After ${round()} of ${ROUNDS}</small></div>${standings(rows, true)}<button class="btn ghost wide" data-a="tab" data-r="ranks">Full table</button></section>
    <section class="pnl"><div class="h2">Form <small>Last five</small></div><div class="formrow">${form}</div></section>
    <section class="last"><div class="h2">Match report</div>${last ? report(last) : emptyReport()}</section>
  </div></div>`;
}
const headline = (y: number, t: number, me_: string, o: string) => (y - t >= 3 ? `${me_} rout ${o}` : y > t ? `${me_} beat ${o}` : y === t ? `${me_} and ${o} share the points` : t - y === 1 ? `${o} edge ${me_}` : `${o} beat ${me_}`);
/** Empty state: the hook that pulls the first match onto the board. */
const emptyReport = () => `<div class="paper empty tx-paper report"><svg viewBox="0 0 100 64">${pitchFull()}</svg><div class="eh">No report on the board yet</div><div class="meta">Pick your read, test the momentum, and put your first match story here.</div><div class="today">Today's board: <b>${dailyScenario().title}</b></div><div class="row"><button class="btn sm" data-a="next">Play match</button><button class="btn ghost sm" data-a="daily">Daily challenge</button></div></div>`;
/** The compact 3-part report: verdict headline, one compact line (scoreline + two signals), share actions. */
const report = (r: Result) => {
  const o = asOpp(clubById(r.opp));
  return `<div class="paper report tx-paper"><div class="mast"><span>Match report</span><span>${new Date(r.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span></div><div class="hl">${verdictLine(r.you, r.them, r.sig)}</div>
  <div class="cline"><b>${r.you}–${r.them}</b><i></i><span>${r.sig?.rw ?? 0}/${r.sig?.rt ?? 0} reads</span><i></i><span>peak +${r.sig?.mp ?? 0}%</span></div>
  <div class="row"><button class="btn sm" data-a="sharecard">Share card</button><button class="btn ghost sm" data-a="copylink">Copy link</button></div></div>`;
};
/** MatchCardData rebuilt from the stored result — the hub's share actions never depend on live match state. */
function hubCardFromResult(r?: Result): MatchCardData | null {
  if (!r) return null; const c = me(), e = clubById(r.opp);
  return { matchId: r.id, club: c, opp: e, you: r.you, them: r.them, kicker: `Matchday ${two(r.round + 1)}`, headline: verdictLine(r.you, r.them, r.sig), sub: undefined,
    readsWon: r.sig?.rw ?? 0, readsTotal: r.sig?.rt ?? 0, momentumPeak: r.sig?.mp ?? 0, keyRead: r.sig?.kr, formation: load().form, sponsor: sponsorFor('STARKNET') };
}

/** Your seven fixtures, in this season's order, with the other results once a round is played. */
function play(): string {
  const s = load(), c = me(), played = round();
  const rows = schedule(s.season.seed).map((fx, r) => {
    const e = opponentOf(s.season.seed, r, c.id), res = s.season.rounds[r]?.find(x => x.home === c.id || x.away === c.id), you = res ? (res.home === c.id ? res.hg : res.ag) : 0, them = res ? (res.home === c.id ? res.ag : res.hg) : 0;
    const others = (s.season.rounds[r] ?? []).filter(x => x.home !== c.id && x.away !== c.id).map(x => `<span>${clubById(x.home).code} <b>${x.hg}–${x.ag}</b> ${clubById(x.away).code}</span>`).join('');
    const right = res ? `<b class="sc ${outcome({ you, them })}">${you} – ${them}</b>` : r === played ? '<button class="btn sm" data-a="next">Play</button>' : `<span class="soon">${fx.length ? 'Upcoming' : ''}</span>`;
    return `<li class="${r === played ? 'cur' : ''}"><div class="fxl"><em>${two(r + 1)}</em>${crest(asOpp(e), 34)}<div><strong>${e.name}</strong><small>${e.identity}</small></div>${right}</div>${others ? `<div class="others">${others}</div>` : ''}</li>`;
  }).join('');
  return `<div class="h2">Season ${seasonNo()} fixtures <small>${played} of ${ROUNDS} played</small></div><ol class="fixtures">${rows}</ol>
  <div class="h2">More ways to play</div><div class="modes"><button class="mode live" data-a="daily">${icon('star')}<span class="t">Challenge board</span><span class="s">Short tactical scenarios. No season required.</span></button><button class="mode" data-a="soon" data-m="Multiplayer">${icon('people')}<span class="t">Multiplayer</span><span class="soon">Soon</span></button><button class="mode" data-a="soon" data-m="Spectator">${icon('eye')}<span class="t">Spectator</span><span class="soon">Soon</span></button></div>`;
}

function club(): string {
  const c = me(), s = load(), w = s.results.filter(r => r.you > r.them).length, d = s.results.filter(r => r.you === r.them).length, l = s.results.length - w - d, completed = visibleRewardLedger(s).filter(reward => reward.kind === 'match').length;
  return `<div class="card dossier">${crest(c, 84)}<div><div class="d">${c.name}</div><div class="soon code" style="margin-top:8px">${c.identity}</div></div><span class="serial">${c.line}</span></div>
  <div class="h2">Kit</div><div class="card kitcard">${shirt(c)}<div class="swatches">${[c.color, c.secondary, c.accent].map(k => `<i style="--c:${k}"></i>`).join('')}</div></div>
  <div class="h2">Record</div><div class="stats"><div><b>${s.results.length}</b><span>Played</span></div><div><b>${w}</b><span>Won</span></div><div><b>${d}</b><span>Drawn</span></div><div><b>${l}</b><span>Lost</span></div></div><div class="stats" style="margin-top:8px"><div><b>${s.titles}</b><span>Titles</span></div><div style="grid-column:span 3"><b>${s.form}</b><span>${FORMATIONS[s.form].identity}</span></div></div>
  <div class="stats coin-record" style="margin-top:8px"><div><b>${visibleCoinBalance(s).toLocaleString()}</b><span>ZAP Coins</span></div><div style="grid-column:span 3"><b>${completed}</b><span>Rewarded matches</span></div></div>
  <div style="margin-top:10px"><button class="btn ghost" style="width:100%" data-a="formation">Change formation</button></div>
  ${s.results.length ? `<div class="h2">History</div><div class="hist">${s.results.slice(-7).reverse().map(r => `<div>${crest(asOpp(clubById(r.opp)), 26)}<span>${clubById(r.opp).name}</span><span class="sc ${r.you > r.them ? 'w' : r.you < r.them ? 'l' : ''}">${r.you} – ${r.them}</span>${r.tx ? '<span class="rec" title="Recorded">✓</span>' : ''}</div>`).join('')}</div>` : ''}
  <div class="h2">Account <small>Season pass</small></div><div class="card addr">${s.pass?.demo ? 'Demo account: no Starknet address.' : s.pass?.address ?? 'Starknet address not ready yet.'}</div>`;
}
const ranks = () => `<div class="h2">Starknet League <small>Season ${seasonNo()} · after ${round()} of ${ROUNDS}</small></div><div class="pnl">${standings(table(load().season.rounds))}</div>
  ${done() ? '<button class="btn wide" data-a="summary">Season card</button>' : ''}<p class="note">Win 3, draw 1, loss 0. Level clubs are split by goal difference, then goals scored. ${COMMUNITY}</p>`;

/* ---------- formation, versus ---------- */
const COUNTS: Record<FormationId, number[]> = { '4-3-3': [4, 3, 3], '4-5-1': [4, 5, 1], '4-4-2': [4, 4, 2], '3-5-2': [3, 5, 2] };
const POS: Record<string, string[][]> = { def: [[], [], [], ['CB', 'CB', 'CB'], ['LB', 'CB', 'CB', 'RB']], mid: [[], [], [], ['CM', 'CM', 'CM'], ['LM', 'CM', 'CM', 'RM'], ['LM', 'CM', 'CM', 'CM', 'RM']], att: [[], ['ST'], ['ST', 'ST'], ['LW', 'ST', 'RW']] };
/** 11 spots on a 68 x 105 pitch, your goal at the bottom: keeper, then defence, midfield, attack. Same order for every formation, so tokens glide between them. */
function spots(f: FormationId): { x: number; y: number; pos: string }[] {
  const [d, m, a] = COUNTS[f], rows: [number, number, string[]][] = [[d, 78, POS.def[d]], [m, 55, POS.mid[m]], [a, 28, POS.att[a]]], out = [{ x: 34, y: 95, pos: 'GK' }];
  for (const [n, y, labels] of rows) for (let j = 0; j < n; j++) out.push({ x: n === 1 ? 34 : 10 + (48 / (n - 1)) * j, y: n === 2 ? y : y + (n >= 4 && (j === 0 || j === n - 1) ? 5 : 0) - (n === 3 && j === 1 ? 4 : 0), pos: labels[j] });
  return out;
}
/** Real pitch art: mown stripes, grass grain, chalk markings, faint coaching arrows and opposition marks. */
function pitchArt(): string {
  const stripes = Array.from({ length: 10 }, (_, i) => `<rect x="0" y="${i * 10.5}" width="68" height="10.5" fill="${i % 2 ? '#1B5A36' : '#226840'}"/>`).join('');
  const ch = 'fill="none" stroke="#fff" stroke-width=".55" stroke-linecap="round"';
  const arrow = (d: string) => `<path d="${d}" fill="none" stroke="#fff" stroke-width=".4" stroke-dasharray="1.6 1.2" stroke-linecap="round" marker-end="url(#ah)"/>`;
  const xs = [[20, 14], [48, 14], [34, 22], [14, 34], [54, 34], [34, 44]].map(([x, y]) => `<path d="M${x - 1.5} ${y - 1.5}l3 3M${x + 1.5} ${y - 1.5}l-3 3" stroke="#fff" stroke-width=".45" stroke-linecap="round"/>`).join('');
  return `<defs><filter id="gn"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .55 0"/></filter><radialGradient id="vg" cx=".5" cy=".5" r=".75"><stop offset=".55" stop-color="#0B1428" stop-opacity="0"/><stop offset="1" stop-color="#0B1428" stop-opacity=".7"/></radialGradient><clipPath id="pc"><rect width="68" height="105"/></clipPath><marker id="ah" viewBox="0 0 6 6" refX="4.5" refY="3" markerWidth="3.2" markerHeight="3.2" orient="auto"><path d="M0 0.4L5 3 0 5.6" fill="none" stroke="#fff" stroke-width="1" stroke-linecap="round"/></marker></defs>
  <g clip-path="url(#pc)">${stripes}<rect width="68" height="105" filter="url(#gn)" opacity=".1"/><rect width="68" height="105" fill="url(#vg)"/>
  <g ${ch} opacity=".85"><rect x=".3" y=".3" width="67.4" height="104.4"/><path d="M0 52.5H68"/><circle cx="34" cy="52.5" r="9.15"/><circle cx="34" cy="52.5" r=".5" fill="#fff"/><rect x="13.8" y=".3" width="40.4" height="16.5"/><rect x="24.8" y=".3" width="18.4" height="5.5"/><path d="M26.7 16.8a9.15 9.15 0 0 0 14.6 0"/><rect x="13.8" y="88.2" width="40.4" height="16.5"/><rect x="24.8" y="98.7" width="18.4" height="6"/><path d="M26.7 88.2a9.15 9.15 0 0 1 14.6 0"/></g>
  <g opacity=".2">${arrow('M14 70C10 60 14 48 24 42')}${arrow('M54 66C60 56 54 44 46 36')}${arrow('M34 60C32 50 36 40 34 31')}${xs}</g></g><g id="links"></g><g id="toks"></g>`;
}
function formationScreen(): string {
  const s = load();
  return `<header class="top"><button class="back" data-a="back">${icon('back', 18, true)} Back</button><div class="nm" style="text-align:right">Formation</div></header><main class="view fm"><div class="pitchwrap"><svg class="pitchsvg" viewBox="-4 -4 76 113">${pitchArt()}</svg></div>
  <div class="fm-panel"><div class="ftabs">${(Object.keys(FORMATIONS) as FormationId[]).map(f => `<button class="${f === s.form ? 'on' : ''}" data-a="form" data-f="${f}">${f}</button>`).join('')}</div><div class="fid"><b class="i" id="fi"></b><p>Your formation decides which reads you get on the ball.</p><div class="chips" id="fc"></div></div><button class="btn" style="width:100%" data-a="formgo">Continue</button></div></main>`;
}
/** Draw (or glide) the 11 tokens, the passing links and the info card for the saved formation. */
function paintFormation(animate = true): void {
  const s = load(), c = me(), svg = document.querySelector('.pitchsvg'); if (!svg) return;
  const sp = spots(s.form), toks = svg.querySelector('#toks')!, F = FORMATIONS[s.form];
  if (!toks.children.length) toks.innerHTML = sp.map((p, k) => `<g class="tok" style="transform:translate(${p.x}px,${p.y}px)${animate ? '' : ';transition:none'}"><circle class="disc" r="3.9" fill="${k === 0 ? '#FFB020' : c.color}" stroke="#F1EEE4" stroke-width=".55"/><circle r="5.3" fill="none" stroke="${k === 0 ? '#FFB020' : '#A3F522'}" stroke-width=".35" stroke-dasharray="1 .9" opacity=".8"/><path d="M-2.2 -1.6 -1 -2.6h2L2.2 -1.6 1.6 0 1 -.4V2.2h-2V-.4L-1.6 0z" fill="${onColour(k === 0 ? '#FFB020' : c.color)}" opacity=".9"/><text y="8.4">${p.pos}</text></g>`).join(''), requestAnimationFrame(() => requestAnimationFrame(() => toks.querySelectorAll<SVGElement>('.tok').forEach(g => (g.style.transition = ''))));
  else [...toks.children].forEach((g, k) => { (g as SVGElement).style.transform = `translate(${sp[k].x}px,${sp[k].y}px)`; g.querySelector('text')!.textContent = sp[k].pos; });
  const near = (a: number, lo: number, hi: number) => sp.slice(lo, hi).map((p, j) => ({ p, d: Math.abs(p.x - sp[a].x), j: lo + j })).sort((u, v) => u.d - v.d).slice(0, 2);
  const [d, m, a] = COUNTS[s.form], bounds = [[0, 1], [1, 1 + d], [1 + d, 1 + d + m], [1 + d + m, 11]];
  const links: string[] = [];
  for (let r = 0; r < 3; r++) for (let i = bounds[r][0]; i < bounds[r][1]; i++) for (const n of near(i, bounds[r + 1][0], bounds[r + 1][1]).slice(0, r === 0 ? 3 : 2)) links.push(`<path d="M${sp[i].x} ${sp[i].y - 3.2}L${sp[n.j].x} ${sp[n.j].y + 3.4}" stroke="#fff" stroke-width=".2" stroke-dasharray="1.2 1" opacity=".06" stroke-linecap="round"/>`); // faint web: the jersey nodes must pop, not the lines
  void a; svg.querySelector('#links')!.innerHTML = links.join('');
  const fi = document.getElementById('fi'), fc = document.getElementById('fc'); if (fi) fi.textContent = `${s.form} · ${F.identity}`;
  if (fc) fc.innerHTML = [...new Set([...F.mid, ...F.att, ...F.def])].map(r => `<b>${readName(r)}</b>`).join('');
  document.querySelectorAll('.ftabs button').forEach(b => b.classList.toggle('on', (b as HTMLElement).dataset.f === s.form));
}
function stage(c: Club, e: LeagueClub, o: Club, title: string, meta: string): string {
  return `<header class="top"><button class="back" data-a="back" ${kicking ? 'disabled' : ''}>${icon('back', 18, true)} Back</button><div class="nm" style="text-align:right">${title}</div></header><main class="view"><div class="vs-stage"><div class="vs-side a" style="--c:${c.color}">${crestOn(c, c.color, 110)}<div class="nm">${c.name}</div><div class="tg">You</div></div><div class="vs-side b" style="--c:${o.color}">${crestOn(o, o.color, 110)}<div class="nm">${e.name}</div><div class="tg">${e.identity}</div></div><div class="vs-x">VS</div></div>
  <div class="vs-foot"><div class="meta">${meta}</div><div id="kick">${kicking ? `<div class="loadbar"><i id="lb"></i><span id="lt">Loading stadium</span></div>` : `<button class="btn" data-a="kick">Kick off</button>`}</div></div></main>`;
}
function versusScreen(): string {
  const c = me(), s = load(), e = rivalIn();
  return stage(c, e, asOpp(e), `Matchday ${two(round() + 1)} of ${two(ROUNDS)}`, `<b>${s.form}</b><span>${FORMATIONS[s.form].identity}</span><button data-a="formation" ${kicking ? 'disabled' : ''}>Change</button>`);
}
/** The match set up for you in free play: both clubs are drawn at random. */
function freeFixture(i: number): { c: LeagueClub; e: LeagueClub; o: Club } {
  const m = readFree().matches[i], c = clubById(m.you), e = clubById(m.opp);
  return { c, e, o: asOpp(e, c.color) };
}
function freeVersus(): string {
  const i = freeNow ?? readFree().played, { c, e, o } = freeFixture(i);
  return stage(c, e, o, `Free play · ${i + 1} of ${FREE_MATCHES}`, '<b>4-3-3</b><span>Your clubs are drawn for you</span>');
}

/* ---------- home overlay: free play or season pass ---------- */
function lobby(): string {
  const f = readFree(), n = left(f), wait = refillIn(f, Date.now());
  return `<div class="lobby"><header class="lb-top"><img src="${WORDMARK_LIGHT}" alt="ZAP" draggable="false">${coinPill()}<button class="gear" data-a="settings" aria-label="Settings">${icon('gear', 22)}</button></header>
  <div class="lb-crests">${ECOSYSTEMS.map(e => crest(e, 52)).join('')}</div>
  <div class="lb-card"><h2>How do you want to play?</h2>
    <button class="lb-opt" data-a="free" ${n ? '' : 'disabled'}><b>Play free</b><span>${FREE_MATCHES} quick matches a day with clubs drawn for you.</span><em>${n ? `${n} of ${FREE_MATCHES} ready` : `Refills in <i data-count>${clock(wait)}</i>`}</em></button>
    <button class="lb-opt pass" data-a="join"><b>Season pass</b><span>Join the Starknet League. Pick your club and play a seven-match season.</span><em>Free for now</em></button>
    <p>${COMMUNITY}</p></div></div>`;
}
/** Tick the refill countdowns, and bring free play back the moment it refills. */
window.setInterval(() => {
  const els = document.querySelectorAll('[data-count]'); if (!els.length) return;
  const f = readFree(), wait = refillIn(f, Date.now());
  if (left(f) > 0) { if (route === 'home' && !holder()) render(); return; }
  els.forEach(e => (e.textContent = clock(wait)));
}, 1000);

/* ---------- match host ---------- */
/** On-chain start: the bot must be up, the club registered, then one sponsored start_match. Any failure falls back to an offline match. */
async function chainStart(): Promise<{ matchId: bigint; player: bigint } | null> {
  if (!chainReady()) return null;
  try {
    const ctl = new AbortController(), t = window.setTimeout(() => ctl.abort(), 5000);
    try { const h = await fetch(`${CHAIN.botUrl}/health`, { signal: ctl.signal }); if (!h.ok) throw new Error('bot down'); } finally { window.clearTimeout(t); }
    if (chain.hasUnsettled()) await chain.settleStored().catch(() => null); // an earlier result still waiting to be recorded
    await chain.ensureRegistered(me().name);
    const rival = rivalIn();
    return await chain.startMatch(FORMATION_IDX[load().form] ?? 0, Math.max(0, ECOSYSTEMS.findIndex(x => x.id === rival.id)), FORMATION_IDX[rival.formation] ?? 0);
  } catch (err) { console.warn('chain start failed', err); toast('Playing offline: this result will not be saved on-chain.'); return null; }
}
/** After the club is picked: register it in the background so the first kick-off does not wait. A failure is fine, kick-off tries again. */
const registerInBackground = (): void => { if (chainReady()) void chain.ensureRegistered(me().name).catch(e => console.warn('register_club', e)); };

/** One loader: progress bar, then the match iframe. League matches may first start on-chain. */
async function launchMatch(p: URLSearchParams, onChain: boolean): Promise<void> {
  setInMatch(true);
  kicking = true; render();
  let pr = 0.05; const t = window.setInterval(() => { if (!kicking) return window.clearInterval(t); pr += (0.9 - pr) * 0.06; const lb = document.getElementById('lb'); if (lb) lb.style.width = `${pr * 100}%`; }, 250);
  window.setTimeout(() => { if (kicking) { toast('Taking longer than usual…'); } }, 20000);
  const ch = onChain ? await chainStart() : null; // league matches only
  if (!kicking) return; // the player left while the match was starting
  if (ch) { p.set('cm', ch.matchId.toString()); p.set('cp', '0x' + ch.player.toString(16)); track('starknet_tx', { kind: 'start_match', matchId: ch.matchId.toString() }); }
  host = document.createElement('div'); host.className = 'host'; host.style.cssText = 'opacity:0;pointer-events:none;z-index:1'; frame = document.createElement('iframe'); frame.allow = 'autoplay'; frame.src = `/match?${p}`; host.appendChild(frame); root.appendChild(host);
}

async function startMatch(): Promise<void> {
  const free = route === 'free';
  if (kicking || (free ? !left(readFree()) : done())) return free ? undefined : go('home', false);
  freeNow = free ? readFree().played : null;
  const s = load(), seed = String(1 + Math.floor(Math.random() * 1e6)), fx = freeNow === null ? null : freeFixture(freeNow);
  const p = new URLSearchParams(fx ? { club: fx.c.id, opp: fx.e.id, form: '4-3-3', md: String(freeNow! + 1), free: '1', seed } : { club: me().id, opp: rivalIn().id, form: s.form, md: String(round() + 1), seed });
  if (s.mute) p.set('mute', '1'); for (const k of ['tier', 'fast', 'debug']) if (q.has(k)) p.set(k, q.get(k)!);
  await launchMatch(p, !free); // league matches only
}

/** Challenge kick-off: no chain, no meter — the scenario carries the whole setup. */
async function startChallenge(): Promise<void> {
  if (kicking || !challengeNow) return;
  const sc = challengeNow, my = load().club ? me() : clubById('avnu');
  activeDailyRewardId = sc.slug === dailyScenario().slug ? dailyChallengeRewardId(new Date(), sc.slug) : null;
  const p = new URLSearchParams({ club: my.id, opp: sc.opponent, form: sc.formation, scenario: sc.slug, md: 'CHL', seed: String(1 + Math.floor(Math.random() * 1e6)) });
  if (load().mute) p.set('mute', '1'); for (const k of ['tier', 'fast', 'debug']) if (q.has(k)) p.set(k, q.get(k)!);
  await launchMatch(p, false);
}

/** The challenge launch screen: one objective, the starting score, and one obvious next action. */
function challengeScreen(): string {
  const sc = challengeNow!, my = load().club ? me() : clubById('avnu'), e = clubById(sc.opponent), o = asOpp(e, my.color);
  const dailyReward = sc.slug === dailyScenario().slug;
  return `<header class="top ch-nav"><button class="back" data-a="chexit">${icon('back', 18, true)} Challenges</button><span>MISSION BRIEFING</span></header>
  <main class="view"><section class="ch">
    <span class="ch-kick">CHALLENGE · ${sc.turns} READS</span>
    <h1>${sc.title}</h1>
    <div class="ch-objective"><span>Your mission</span><b>${sc.win.label}</b></div>
    ${dailyReward ? `<div class="ch-reward"><img src="/brand/zap-coin.svg" alt="" draggable="false"><span>Clear today's daily mission for <b>+15 ZAP Coins</b></span></div>` : ''}
    <div class="ch-situation">
      <div><small>Starts</small><b>${sc.start.minute}'</b></div>
      <div class="ch-start-score"><small>Score</small><b>${sc.start.you}–${sc.start.them}</b></div>
      <div class="ch-opponent">${crestOn(o, o.color, 36)}<span><small>Opponent</small><b>${e.name}</b></span></div>
    </div>
    <div class="ch-how"><span>${sc.formation}</span><span>Choose a move; numbers mark the target when you can pass.</span></div>
    <div id="kick">${kicking ? `<div class="loadbar"><i id="lb"></i><span id="lt">Loading stadium</span></div>` : `<button class="btn challenge-start" data-a="kick">Start mission <span aria-hidden="true">→</span></button>`}</div>
  </section></main>`;
}
window.addEventListener('message', ev => {
  if (ev.origin !== location.origin || !frame || ev.source !== frame.contentWindow) return;
  const d = ev.data as { zap: string; you?: number; them?: number; stoppage?: number; reads?: { you: string[]; them: string[] }; read?: string; carried?: boolean; turn?: number };
  if (d.zap === 'ready' && kicking) { if (freeNow !== null) spendFree(); kicking = false; const lb = document.getElementById('lb'); if (lb) lb.style.width = '100%';
    track('match_started', { mode: freeNow !== null ? 'free' : challengeNow ? 'challenge' : 'league', scenario: challengeNow?.slug ?? '', opponent: challengeNow ? challengeNow.opponent : freeNow !== null ? freeFixture(freeNow).e.id : rivalIn().id, formation: challengeNow?.formation ?? load().form });
    window.setTimeout(() => { route = 'match'; render(); host!.style.cssText = 'z-index:20'; frame!.classList.add('on'); }, 250); }
  if (d.zap === 'turn') track('turn_committed', { read: d.read ?? '', carried: !!d.carried, turn: d.turn ?? 0, mode: freeNow !== null ? 'free' : challengeNow ? 'challenge' : 'league', scenario: challengeNow?.slug ?? '' });
  if (d.zap === 'chainerror') { leaveMatch(); go('versus', false); toast('Lost connection to the opponent. That match was not saved.'); }
  if (d.zap === 'fulltime') { const ft = d as unknown as FullTime, mode = freeNow, dailyRewardId = ft.scenario ? activeDailyRewardId : null;
    if (ft.scenario) activeDailyRewardId = null;
    track('match_completed', { mode: ft.scenario ? 'challenge' : mode !== null ? 'free' : 'league', scenario: ft.scenario?.slug ?? '', you: ft.you, them: ft.them, outcome: ft.you > ft.them ? 'win' : ft.you < ft.them ? 'loss' : 'draw', reads_won: ft.turns.filter(x => x.w === 'you').length, turns: ft.turns.length, early: ft.early });
    window.setTimeout(() => (ft.scenario ? showChallengeResult(ft, dailyRewardId) : mode === null ? showResult(ft) : showFreeResult(ft, mode)), ft.early ? 300 : 1400); }
});

/** Match stats from the turn log: duels, momentum swing, key moments. All derived from what actually happened, nothing invented. */
function statsBlock(d: FullTime, c: Club, o: Club): string {
  const t = d.turns, w = t.filter(x => x.w === 'you').length, l = t.filter(x => x.w === 'them').length, e = t.length - w - l, tot = Math.max(1, t.length);
  let acc = 0; const pts = [0, ...t.map(x => (acc += x.mo))], lo = Math.min(0, ...pts), hi = Math.max(0, ...pts), span = Math.max(4, hi - lo), X = (i: number) => (i / Math.max(1, pts.length - 1)) * 200, Y = (v: number) => 4 + (1 - (v - lo) / span) * 40;
  const spark = `<svg class="spark" viewBox="0 0 200 48" preserveAspectRatio="none"><path d="M0 ${Y(0)}H200" stroke="#9AA7BC" stroke-width=".6" stroke-dasharray="3 3" fill="none"/><polyline points="${pts.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}" fill="none" stroke="var(--ink)" stroke-width="1.8" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>${t.map((x, i) => (x.g ? `<circle cx="${X(i + 1).toFixed(1)}" cy="${Y(pts[i + 1]).toFixed(1)}" r="3.4" fill="${x.g === 'you' ? c.color : o.color}" stroke="#0B1428" stroke-width="1.2"/>` : '')).join('')}</svg>`;
  const nm = (r: string) => readName(r), goals = t.filter(x => x.g);
  const bestYou = goals.find(x => x.g === 'you') ?? [...t].filter(x => x.w === 'you').sort((u, v) => v.mo - u.mo)[0], bestThem = goals.find(x => x.g === 'them') ?? [...t].filter(x => x.w === 'them').sort((u, v) => u.mo - v.mo)[0];
  const mostUsed = (() => { const n: Record<string, number> = {}; d.reads.you.forEach(r => (n[r] = (n[r] ?? 0) + 1)); const top = Object.entries(n).sort((u, v) => v[1] - u[1])[0]; return top ? `${nm(top[0])} · ${top[1]} of ${d.reads.you.length}` : '–'; })();
  const key = (x: Turn | undefined, who: string) => (x ? `<div class="kmo"><b>${x.m}'</b><span><em>${who}</em>${x.g ? 'Goal' : 'Won the duel'}: ${nm(x.yr)} v ${nm(x.or)}</span></div>` : '');
  const bar = (n: number, cls: string) => `<i class="${cls}" style="flex:${n}"></i>`;
  return `<div class="stats-card"><div class="sh2">Duels <small>${t.length} played</small></div>
    <div class="duel"><b>${w}</b><div class="dbar">${bar(w, 'y')}${bar(e, 'e')}${bar(l, 't')}</div><b>${l}</b></div><div class="dleg"><span>${c.code} won</span><span>${e} even</span><span>${o.code} won</span></div>
    <div class="sh2">Momentum <small>your swing</small></div>${spark}
    <div class="sh2">Key moments</div><div class="kmos">${key(bestYou, 'You')}${key(bestThem, o.code)}${bestYou || bestThem ? '' : '<div class="kmo"><span>A quiet one. No clear swings.</span></div>'}</div>
    ${d.goals ? `<div class="sh2">Match goals <small>${d.goals.filter(g => g.done).length} of ${d.goals.length}</small></div><div class="kmos">${d.goals.map(g => `<div class="kmo"><b>${g.done ? '★' : '☆'}</b><span>${g.label}</span></div>`).join('')}</div>` : ''}
    <div class="sh2">Most used read</div><div class="mu">${mostUsed}</div></div>`;
}
const settleView = (st: { s: 'wait' | 'ok' | 'fail' | 'off'; tx?: string }): string => st.s === 'off' ? `<span class="settle">Not saved on-chain</span>` : st.s === 'ok' ? `<span class="settle ok"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M5 12l5 5 9-10" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>Recorded<small>${shortTx(st.tx ?? '')}</small></span>` : st.s === 'fail' ? `<span class="settle fail">Not recorded yet<button data-a="retry">Retry</button></span>` : `<span class="settle wait"><i></i>Match ending…</span>`;
let lastSettle: { input: SettleInput; at: number } | null = null;
/** Fire settle_match once per match. The card is already on screen, so the wait sits behind the full-time moment. */
async function runSettle(input: SettleInput, at: number): Promise<void> {
  lastSettle = { input, at }; const paint = (st: Parameters<typeof settleView>[0]) => { const el = document.getElementById('settle'); if (el) el.innerHTML = settleView(st); }; paint({ s: 'wait' });
  try { const { tx } = await settleMatch(input); update(v => { const r = v.results.find(x => x.id === input.matchId); if (r) r.tx = tx; }); paint({ s: 'ok', tx }); track('starknet_tx', { kind: 'settle_match', matchId: input.matchId, tx }); }
  catch { paint({ s: 'fail' }); }
}

const rowsFor = (rows: Row[]) => { const at = rows.findIndex(r => r.id === me().id), from = Math.max(0, Math.min(at - 2, rows.length - 5)); return rows.slice(from, from + 5).map((r, k) => ({ pos: from + k + 1, name: clubById(r.id).name, pts: r.pts, you: r.id === me().id })); };
let card: { data: CardData; text: string } | null = null;
/** The match report card for the last match — league result or challenge — ready to draw and to link. */
let mcard: MatchCardData | null = null;
function matchCard(d: { you: number; them: number }, opp: LeagueClub): void {
  const rows = table(load().season.rounds), c = me(), pos = positionOf(rows, c.id), next = done() ? null : rivalIn();
  card = { data: { club: c, kicker: `Matchday ${two(round())}`, big: `${d.you} – ${d.them}`, sub: `${c.name} v ${opp.name}`, stats: [['Position', ordinal(pos)], ['Points', String(rows[pos - 1].pts)], ['Next', next ? next.name : 'Done']], table: rowsFor(rows), footer: COMMUNITY },
    text: `${c.name} ${d.you}-${d.them} ${opp.name}. ${ordinal(pos)} in the Starknet League on ZAP.` };
}
function showResult(d: FullTime): void {
  const c = me(), s = load(), r = round(), matchId = `${c.id}-${s.season.seed}-${r}`;
  if (done() || s.results.some(x => x.id === matchId)) return;
  const e = rivalIn(r), o = asOpp(e), sig = sigOf(d);
  let earned: CoinReward[] = [];
  update(v => {
    v.season.rounds.push(playRound(v.season.seed, r, c.id, d));
    v.results.push({ opp: e.id, you: d.you, them: d.them, at: Date.now(), season: v.season.no, round: r, id: matchId, early: d.early, sig });
    earned = addMatchRewards(v, `league:${matchId}`, d);
    if (done() && table(v.season.rounds)[0].id === c.id) v.titles++;
  });
  if (earned.length) syncCoinAccountInBackground();
  const rewardHtml = rewardNotice(earned, visibleCoinBalance());
  const rows = table(load().season.rounds), pos = positionOf(rows, c.id), over = done(), next = over ? null : rivalIn();
  matchCard(d, e);
  mcard = { matchId, club: c, opp: e, you: d.you, them: d.them, kicker: `Matchday ${two(r + 1)} • FT`, headline: verdictLine(d.you, d.them, sig), sub: `${c.name} v ${e.name} · Starknet League`, readsWon: sig.rw ?? 0, readsTotal: sig.rt ?? 0, momentumPeak: sig.mp ?? 0, keyRead: sig.kr, formation: s.form, sponsor: sponsorFor('STARKNET') };
  const el = document.createElement('div'); el.className = 'result'; el.style.setProperty('--them', o.color);
  el.innerHTML = `<div class="paper ft"><div class="stripe"></div><div class="mast"><span>Matchday ${two(r + 1)}</span><span>${d.early ? 'Simulated' : d.stoppage ? `90+${d.stoppage}'` : "90'"} · Full time</span></div><div class="hl">${mcard.headline}</div>
  <div class="scoreline">${crest(onPaper(c), 54)}<div class="sc">${d.you} – ${d.them}</div>${crest(onPaper(o), 54)}</div><div id="settle" class="settlerow">${settleView({ s: d.chain || devSettle ? 'wait' : 'off' })}</div>
  ${rewardHtml}
  <div class="meta">${commentary(load().season.rounds, c.id)}</div>
  <div class="trio"><div><small>Reads</small><b>${sig.rw ?? 0}/${sig.rt ?? 0}</b></div><div><small>Peak momentum</small><b>+${sig.mp ?? 0}%</b></div><div><small>Next</small><b>${next ? next.name : 'Done'}</b></div></div>
  ${standings(rows)}
  <button class="btn" data-a="${over ? 'summary' : 'again'}">${over ? 'See your season' : `Next: ${next!.name}`}</button><button class="btn ghost" data-a="sharecard">Share match card</button><button class="btn ghost" data-a="copylink">Copy link</button>
  ${statsBlock(d, onPaper(c), onPaper(o))}
  ${compareReads(d.reads.you, d.reads.them, onPaper(c), onPaper(o)).replace('class="cmp"', `class="cmp" style="--you:${onPaper(c).color};--them:${onPaper(o).color}"`)}
  <button class="btn ghost" data-a="hubback">Back to hub</button></div>`;
  root.appendChild(el);
  track('full_time', { you: d.you, them: d.them, outcome: d.you > d.them ? 'win' : d.you < d.them ? 'loss' : 'draw', opponent: e.id });
  if (d.chain || devSettle) void runSettle({ matchId, seed: d.seed, opponent: e.name, formation: load().form, early: d.early, you: d.you, them: d.them, turns: d.turns }, Date.now());
}
/** Full time in free play. Nothing goes to the league; after the last one the next step is joining it. */
function showFreeResult(d: FullTime, i: number): void {
  if (document.querySelector('.result') || !frame) return;
  const { c, e, o } = freeFixture(i); scoreFree(i, d.you, d.them);
  const f = readFree(), more = left(f) > 0, reward = creditMatchRewards(`free:${f.since}:${i}`, d);
  const el = document.createElement('div'); el.className = 'result'; el.style.setProperty('--them', o.color);
  const join = `<button class="btn" data-a="join">Continue with social login</button><div class="meta join">Join the Starknet League with your own club.</div>`;
  el.innerHTML = `<div class="paper ft"><div class="stripe"></div><div class="mast"><span>Free play · ${i + 1} of ${FREE_MATCHES}</span><span>${d.early ? 'Simulated' : d.stoppage ? `90+${d.stoppage}'` : "90'"} · Full time</span></div><div class="hl">${headline(d.you, d.them, c.name, e.name)}</div>
  <div class="scoreline">${crest(onPaper(c), 54)}<div class="sc">${d.you} – ${d.them}</div>${crest(onPaper(o), 54)}</div>
  ${rewardNotice(reward.earned, reward.balance)}
  ${more ? `<button class="btn" data-a="freenext">Play match ${f.played + 1}</button><button class="btn ghost" data-a="join">Join the Starknet League</button>` : `<div class="meta">That’s today’s free play. It refills in <b data-count>${clock(refillIn(f, Date.now()))}</b>.</div>${join}`}
  <button class="btn ghost" data-a="sharecard">Share match card</button><button class="btn ghost" data-a="copylink">Copy link</button>
  ${statsBlock(d, onPaper(c), onPaper(o))}
  ${compareReads(d.reads.you, d.reads.them, onPaper(c), onPaper(o)).replace('class="cmp"', `class="cmp" style="--you:${onPaper(c).color};--them:${onPaper(o).color}"`)}
  <button class="btn ghost" data-a="freeback">Back to home</button></div>`;
  root.appendChild(el);
  const sig = sigOf(d);
  mcard = { matchId: `free-${i + 1}-${Date.now().toString(36)}`, club: c, opp: e, you: d.you, them: d.them, kicker: `Free play • Match ${i + 1}`, headline: headline(d.you, d.them, c.name, e.name), sub: `${c.name} v ${e.name} · Free play`, readsWon: sig.rw ?? 0, readsTotal: sig.rt ?? 0, momentumPeak: sig.mp ?? 0, keyRead: sig.kr, formation: '4-3-3' };
}
/** Full time on a challenge: the verdict against the win condition, the two signals, share + replay. */
function showChallengeResult(d: FullTime, dailyId: string | null): void {
  const sc = challengeNow; if (!sc || !d.scenario || document.querySelector('.result') || !frame) return;
  const my = load().club ? me() : clubById('avnu'), e = clubById(sc.opponent), o = asOpp(e, my.color), sig = sigOf(d), won = d.scenario.won;
  const reward = creditMatchRewards(`challenge:${sc.slug}:${d.seed}`, d, dailyId ? { id: dailyId, cleared: won } : undefined);
  mcard = { matchId: `${my.id}-vs-${e.id}-${sc.slug}`, club: my, opp: e, you: d.you, them: d.them, kicker: `${sc.title} • ${sc.start.minute}' START`, headline: won ? 'Mission complete' : 'Mission not complete', sub: d.scenario.label, readsWon: sig.rw ?? 0, readsTotal: sig.rt ?? 0, momentumPeak: sig.mp ?? 0, keyRead: sig.kr, formation: sc.formation, sponsor: sc.sponsor, challenge: { slug: sc.slug, label: sc.win.label, won } };
  const el = document.createElement('div'); el.className = 'result challenge-result'; el.style.setProperty('--them', o.color);
  el.innerHTML = `<div class="paper ft"><div class="stripe"></div><div class="mast"><span>${sc.title}</span><span>${d.stoppage ? `90+${d.stoppage}'` : "90'"} · Full time</span></div><div class="hl">${won ? 'Mission complete' : 'Mission not complete'}</div>
  ${won ? `<div class="challenge-cert" role="status" aria-label="Challenge passed">
    <span class="cert-mark"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4.5 4.5L19 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
    <span class="cert-copy"><b>CHALLENGE CERTIFIED</b><small>MISSION CLEARED · ZAP FC</small></span>
    <span class="cert-stamp" aria-hidden="true">PASS</span>
  </div>` : ''}
  <div class="scoreline">${crest(onPaper(my), 54)}<div class="sc">${d.you} – ${d.them}</div>${crest(onPaper(o), 54)}</div>
  ${rewardNotice(reward.earned, reward.balance)}
  <div class="meta ${won ? 'won' : 'lost'}"><b>Your mission:</b> ${sc.win.label}</div>
  <div class="trio"><div><small>Reads</small><b>${sig.rw ?? 0}/${sig.rt ?? 0}</b></div><div><small>Peak momentum</small><b>+${sig.mp ?? 0}%</b></div><div><small>Start</small><b>${sc.start.you}–${sc.start.them} · ${sc.start.minute}'</b></div></div>
  <button class="btn challenge-replay" data-a="challengeagain">${won ? 'Replay mission' : 'Try again'}</button>
  <div class="challenge-result-actions"><button class="btn ghost" data-a="sharecard">Match card</button><button class="btn ghost" data-a="chexit">All missions</button></div>
  <details class="challenge-details"><summary>Match details</summary>${statsBlock(d, onPaper(my), onPaper(o))}${compareReads(d.reads.you, d.reads.them, onPaper(my), onPaper(o)).replace('class="cmp"', `class="cmp" style="--you:${onPaper(my).color};--them:${onPaper(o).color}"`)}</details></div>`;
  root.appendChild(el);
}
/** End of season: final standings and the card worth posting. */
function showSummary(): void {
  const c = me(), rows = table(load().season.rounds), pos = positionOf(rows, c.id), mine = rows[pos - 1], champ = clubById(rows[0].id), won = pos === 1;
  card = { data: { club: c, kicker: `Season ${seasonNo()}`, big: won ? 'Champions' : `${ordinal(pos)} place`, sub: won ? `${c.name} win the league` : `${c.name} · Champions: ${champ.name}`, stats: [['Points', String(mine.pts)], ['Won', String(mine.w)], ['Drawn', String(mine.d)], ['Lost', String(mine.l)]], table: rowsFor(rows), footer: COMMUNITY },
    text: won ? `${c.name} are Starknet League champions on ZAP, ${mine.pts} points.` : `I took ${c.name} to ${ordinal(pos)} in the Starknet League on ZAP. Champions: ${champ.name}.` };
  const el = document.createElement('div'); el.className = 'result';
  el.innerHTML = `<div class="paper ft"><div class="stripe"></div><div class="mast"><span>Starknet League · Season ${seasonNo()}</span><span>Final standings</span></div><div class="hl">${won ? `${c.name} are champions` : `${c.name} finish ${ordinal(pos)}`}</div>
  <div class="scoreline">${crest(onPaper(c), 96)}</div>
  <div class="trio four"><div><small>Points</small><b>${mine.pts}</b></div><div><small>Won</small><b>${mine.w}</b></div><div><small>Drawn</small><b>${mine.d}</b></div><div><small>Lost</small><b>${mine.l}</b></div></div>
  <div class="meta">Season champion: <b>${champ.name}</b></div>${standings(rows)}
  <button class="btn" data-a="share">Share your season</button><button class="btn ghost" data-a="newseason">Start season ${String(load().season.no + 1).padStart(2, '0')}</button><button class="btn ghost" data-a="hubback">Back to hub</button></div>`;
  root.appendChild(el);
}

/* ---------- sheets ---------- */
function sheet(html: string): HTMLElement { document.querySelector('.sheet')?.remove(); const d = document.createElement('div'); d.className = 'sheet'; d.innerHTML = `<div class="in">${html}</div>`; root.appendChild(d); return d; }
async function showMatchCardPreview(d: MatchCardData, message: string, where: 'result' | 'hub'): Promise<void> {
  const s = sheet(`<h2>Your match card</h2><p>Review it before you share or download.</p><div class="match-card-preview" id="match-card-preview"><span>Preparing your card…</span></div><div class="match-card-actions"><button class="btn" id="share-match-card" disabled>Share card</button><button class="btn ghost" id="download-match-card" disabled>Download card</button><button class="btn ghost" id="close-match-card">Close</button></div>`);
  s.classList.add('match-card-sheet');
  s.querySelector('#close-match-card')!.addEventListener('click', () => s.remove());
  const preview = s.querySelector<HTMLElement>('#match-card-preview')!, share = s.querySelector<HTMLButtonElement>('#share-match-card')!, download = s.querySelector<HTMLButtonElement>('#download-match-card')!;
  try {
    const canvas = await drawMatchCard(d), blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Could not render the match card image');
    const file = new File([blob], 'zap-match-report.png', { type: 'image/png' });
    canvas.className = 'match-card-image'; canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', `${d.headline}: ${d.club.name} ${d.you}, ${d.opp.name} ${d.them}`);
    preview.replaceChildren(canvas);
    share.disabled = false; download.disabled = false;
    share.addEventListener('click', () => { track('share_clicked', { where, kind: 'image' }); void shareMatchCard(d, message, { canvas, file }); });
    download.addEventListener('click', () => { track('share_clicked', { where, kind: 'download' }); void downloadMatchCard(d, { canvas, file }); });
  } catch {
    preview.textContent = 'Could not create the card preview. Please close this and try again.';
    toast('Could not make the card');
  }
}
/* ---------- season pass: social sign-in, wallet in the background, club pick ---------- */
let making: Promise<void> | null = null;
/** Create (or reopen) the Starknet wallet and remember its address. */
function makeWallet(): Promise<void> {
  making ??= account.starknetWallet().then(w => { update(x => { if (x.pass) x.pass.address = String(w.address); }); }).catch(e => { making = null; throw e; });
  return making;
}
const needsWallet = () => { const p = load().pass; return !!p && !p.demo && !p.address; };
/** Signed in: start the wallet and get the player to a club while it is made. */
async function identifyAccount(): Promise<void> {
  if (account.demo) return;
  try {
    const userId = await account.analyticsUserId();
    if (userId) identifyUser(userId);
  } catch (e) { console.warn('[ZAP analytics] Could not identify signed-in user', e); }
}
async function joined(returnRoute?: Route): Promise<void> {
  await identifyAccount();
  track('sign_in_completed');
  leaveMatch(); document.querySelector('.sheet')?.remove();
  update(x => { x.pass = { demo: account.demo, ...(x.pass?.demo === account.demo ? { address: x.pass.address } : {}) }; });
  await syncCoinAccount().catch(error => {
    console.warn('[ZAP rewards] Could not sync after sign-in', error);
    toast('Could not sync ZAP Coins. They will retry when you reconnect.');
  });
  go(returnRoute ?? 'home', false);
  if (returnRoute && load().club && !needsWallet()) { toast('Welcome back'); return; }
  // A season already under way keeps its club.
  if (load().club && round() > 0 && !needsWallet()) toast('Welcome back'); else pickSheet();
}
function signInSheet(): void {
  track('sign_in_started');
  const head = '<h2>Join the Starknet League</h2><p>Season pass: free for now.</p>';
  const s = sheet(account.demo
    ? `${head}<p><b>Demo mode.</b> Sign-in keys are not set up on this build, so no real login happens and no wallet is made.</p><button class="btn" id="demo">Continue with a demo account</button><button class="btn ghost" id="no">Not now</button>`
    : `${head}<button class="btn paper" id="google">Continue with Google</button><form id="mail"><input class="field mail" id="email" type="email" autocomplete="email" placeholder="Email address" required><button class="btn ghost">Email me a code</button></form><form id="otp" hidden><input class="field" id="code" inputmode="numeric" autocomplete="one-time-code" placeholder="6-digit code" required><button class="btn">Sign in</button></form><div class="err" role="alert"></div><button class="btn ghost" id="no">Not now</button>`);
  $('#no', s).addEventListener('click', () => s.remove());
  if (account.demo) return void $('#demo', s).addEventListener('click', () => { void joined(); });
  const err = $('.err', s), run = async (job: () => Promise<void>, fail: string) => {
    err.textContent = ''; s.classList.add('busy');
    try { await job(); } catch (e) { console.warn(e); err.textContent = fail; }
    s.classList.remove('busy');
  };
  const email = () => $<HTMLInputElement>('#email', s).value.trim();
  $('#google', s).addEventListener('click', () => void run(account.googleStart, 'Google sign-in did not start. Check your connection and try again.'));
  $('#mail', s).addEventListener('submit', ev => { ev.preventDefault(); void run(async () => { await account.sendCode(email()); $('#otp', s).hidden = false; $('#code', s).focus(); }, 'The code was not sent. Check the address and try again.'); });
  $('#otp', s).addEventListener('submit', ev => { ev.preventDefault(); void run(async () => { await account.verifyCode(email(), $<HTMLInputElement>('#code', s).value.trim()); await joined(); }, 'That code did not work.'); });
}
/** After sign-in (and between seasons): pick one of the eight clubs. */
function pickSheet(): void {
  const locked = !!load().club && round() > 0;
  let chosen = load().club ?? '', waiting = false;
  const s = sheet(`<h2>${locked ? 'Finishing your account' : 'Pick your club'}</h2><p>${locked ? 'Your season carries on with the same club.' : `Eight clubs, seven matches. ${COMMUNITY}`}</p><div class="wstat" role="status"></div>${locked ? '' : `<div class="picks">${ECOSYSTEMS.map(e => `<button data-id="${e.id}" aria-pressed="${e.id === chosen}">${shirt(e)}<b>${e.name}</b><small>${e.identity}</small></button>`).join('')}</div>`}<button class="btn" id="go"></button>`);
  const btn = $<HTMLButtonElement>('#go', s), stat = $('.wstat', s);
  const label = () => { btn.disabled = !chosen || waiting; btn.textContent = !chosen ? 'Choose a club' : waiting ? 'Finishing your account…' : `Play as ${clubById(chosen).name}`; };
  const finish = () => { track('club_picked', { club: chosen }); update(x => { x.club = chosen; }); s.remove(); render(); registerInBackground(); };
  const status = () => {
    const p = load().pass;
    stat.textContent = p?.demo ? 'Demo account: no Starknet address.' : p?.address ? `Your Starknet address: ${account.shortAddress(p.address)}` : 'Creating your Starknet address…';
  };
  const wallet = () => {
    status(); if (!needsWallet()) return;
    makeWallet().then(() => { if (!s.isConnected) return; status(); if (waiting) finish(); }).catch(e => {
      console.warn(e); if (!s.isConnected) return; waiting = false; label();
      stat.innerHTML = 'Your Starknet address could not be created. <button class="link" id="again">Try again</button> <button class="link" id="out">Sign out</button>';
      $('#again', s).addEventListener('click', wallet); $('#out', s).addEventListener('click', () => void leaveAccount());
    });
  };
  s.querySelectorAll<HTMLElement>('[data-id]').forEach(b => b.addEventListener('click', () => { chosen = b.dataset.id!; s.querySelectorAll('[data-id]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); label(); }));
  btn.addEventListener('click', () => { if (!needsWallet()) return finish(); waiting = true; label(); wallet(); });
  label(); wallet();
}
async function leaveAccount(): Promise<void> {
  activeRewardUserId = null; rewardSyncGeneration++;
  await account.signOut(); resetIdentity(); making = null; chain.resetChain(); update(x => { delete x.pass; });
  document.querySelector('.sheet')?.remove(); leaveMatch(); go('home', false);
}
function settingsSheet(): void {
  const s0 = load(), p = holder() ? s0.pass! : null;
  const installed = installedStandalone();
  const s = sheet(`<h2>Settings</h2><button class="btn ghost" id="install" ${installed ? 'disabled' : ''}>${installed ? 'Already installed' : 'Add to Home Screen'}</button><button class="btn ghost" id="snd">Sound: ${s0.mute ? 'Off' : 'On'}</button>${p ? '<button class="btn ghost" id="out">Sign out</button>' : ''}<button class="btn ghost" id="rs">Start over</button><p>Start over signs you out and clears your club and league progress on this device. It does not refill free play.</p><button class="btn paper" id="cl">Close</button>`);
  $('#install', s).addEventListener('click', () => { void installApp().catch(e => { console.warn('PWA install failed', e); toast('Could not start installation. Try your browser menu.'); }); });
  $('#snd', s).addEventListener('click', e => { const v = update(x => { x.mute = !x.mute; }); (e.currentTarget as HTMLElement).textContent = `Sound: ${v.mute ? 'Off' : 'On'}`; refreshAudio(); });
  s.querySelector('#out')?.addEventListener('click', () => void leaveAccount());
  let armed = false; $('#rs', s).addEventListener('click', e => { const b = e.currentTarget as HTMLElement; if (!armed) { armed = true; b.textContent = 'Tap again to erase everything'; return; } void leaveAccount().then(() => { reset(); render(); }); });
  $('#cl', s).addEventListener('click', () => s.remove());
}

/* ---------- actions ---------- */
root.addEventListener('click', ev => {
  const t = (ev.target as HTMLElement).closest('[data-a]') as HTMLElement | null; if (!t) return; const a = t.dataset.a, s = load();
  if (a === 'tab') go(t.dataset.r as Route);
  else if (a === 'settings') settingsSheet();
  else if (a === 'soon') toast(`${t.dataset.m} is coming soon`);
  else if (a === 'next') go(s.formSet ? 'versus' : 'formation');
  else if (a === 'share') { if (card) void shareCard(card.data, card.text); }
  else if (a === 'sharecard') { const d = mcard ?? hubCardFromResult(seasonResults().at(-1) ?? load().results.at(-1)); if (d) void showMatchCardPreview(d, d.challenge ? `I ${d.challenge.won ? 'beaten' : 'failed'} the ${d.kicker.split('•')[0].trim()} challenge on ZAP — beat this:` : `${d.club.name} ${d.you}-${d.them} ${d.opp.name}. Beat my tactics:`, mcard ? 'result' : 'hub'); }
  else if (a === 'copylink') { const d = mcard ?? hubCardFromResult(seasonResults().at(-1) ?? load().results.at(-1)); if (d) { track('share_clicked', { where: mcard ? 'result' : 'hub', kind: 'link' }); void copyLink(shareUrl(d)); } }
  else if (a === 'daily') { track('cta_click', { where: 'hub_daily_challenge' }); location.href = '/daily'; }
  else if (a === 'summary') { leaveMatch(); go('home', false); showSummary(); }
  else if (a === 'newseason') { leaveMatch(); nextSeason(); route = 'home'; render(); pickSheet(); }
  else if (a === 'form') { update(x => { x.form = t.dataset.f as FormationId; }); paintFormation(); }
  else if (a === 'formgo') { update(x => { x.formSet = true; }); go('versus', false); }
  else if (a === 'formation') go('formation');
  else if (a === 'back') { if (!kicking) history.back(); }
  else if (a === 'kick') { track('kickoff_click'); if (challengeNow) void startChallenge(); else void startMatch(); }
  else if (a === 'retry') { if (lastSettle) void runSettle(lastSettle.input, lastSettle.at); }
  else if (a === 'join') { if (holder()) void joined(); else signInSheet(); }
  else if (a === 'free') { track('free_play_click'); freeNow = null; go('free'); }
  else if (a === 'freenext') { leaveMatch(); freeNow = null; go('free', false); }
  else if (a === 'freeback') { leaveMatch(); freeNow = null; go('home', false); }
  else if (a === 'again' || a === 'hubback') { const again = a === 'again'; leaveMatch(); if (challengeNow && !again) go('challenge', false); else if (again) go('versus', false); else go('home', false); }
  else if (a === 'challengeagain') { leaveMatch(); void startChallenge(); }
  else if (a === 'chexit') location.href = '/daily';
});

/* ---------- intro: split screen, preload, then the hub ---------- */
async function preload(cb: (p: number) => void): Promise<void> {
  const files = [innerWidth <= 900 ? 'stadium_low.glb' : 'stadium_high.glb', 'player.glb', 'crowd.json'];
  let done = 0; const tick = () => cb(++done / (files.length + 1));
  await Promise.all([...files.map(f => fetch(`/models/${f}`).then(r => r.arrayBuffer()).catch(() => null).then(tick)), (document.fonts?.ready ?? Promise.resolve()).then(tick)]);
}
async function intro(): Promise<void> {
  const c = holder() && load().club ? me() : null, c1 = c?.color ?? '#1E6BFF', e = ECOSYSTEMS[(Date.now() >> 12) % N], c2 = opponentKit(e, c1);
  const el = document.createElement('div'); el.className = 'intro'; el.style.cssText = `--c1:${c1};--c2:${c2}`;
  el.innerHTML = `<div class="half l"></div><div class="half r"></div><div class="mark">${wordmark()}</div><div class="tag">Play different</div><div class="pb"><i></i></div>`; root.appendChild(el);
  const bar = $('.pb i', el) as HTMLElement; let real = 0; const t0 = performance.now();
  const ramp = window.setInterval(() => { bar.style.width = `${Math.min(real, (performance.now() - t0) / 2200) * 100}%`; }, 80);
  await Promise.all([preload(p => (real = p)), sleep(2200)]); real = 1; bar.style.width = '100%'; window.clearInterval(ramp);
  if (!c) { $('.pb', el).remove(); const tap = document.createElement('div'); tap.className = 'tap'; tap.textContent = 'Tap to start'; el.appendChild(tap); await new Promise<void>(r => el.addEventListener('pointerdown', () => r(), { once: true })); }
  el.classList.add('out'); await sleep(600); el.remove();
}
/** After the intro: finish a Google redirect, or pick up an account that was interrupted. */
async function boot(): Promise<void> {
  if (q.has('privy_oauth_code')) {
    const back = await account.finishRedirect().catch(e => { console.warn(e); toast('Sign-in did not finish. Try again.'); return false; });
    if (back) {
      const savedRoute = account.takeOAuthReturnRoute();
      const resume = validRoute(savedRoute) && savedRoute !== 'match' && savedRoute !== 'free' ? savedRoute : 'home';
      await joined(resume);
      return;
    }
    signInSheet();
    return;
  }
  await intro();
  if (holder() && !account.demo) {
    await identifyAccount();
    await syncCoinAccount().catch(error => {
      console.warn('[ZAP rewards] Could not restore signed-in balance', error);
      toast('Could not sync ZAP Coins. They will retry when you reconnect.');
    });
    if (!challengeNow) render();
  }
  if (challengeNow) track('challenge_link_opened', { slug: challengeNow.slug, from: q.get('from') ?? 'link' });
  if (challengeNow) { route = 'challenge'; render(); } else if (holder() && (!load().club || needsWallet())) pickSheet();
  else if (chainReady() && chain.hasUnsettled()) void chain.settleWithRetries().catch(e => console.warn('settle on boot', e)); // the tab was closed before the result was recorded
}

initAudio();
warmServices(); // wake the gateway and bot services now, so sign-in never waits on a cold start
trackAppOpen();
route = (TABS as string[]).includes(location.hash.slice(1)) ? (location.hash.slice(1) as Route) : challengeNow ? 'challenge' : 'home';
saveRoute(route, false);
render();
void boot();
