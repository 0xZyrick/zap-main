import type { Read } from '../rules';
import type { Session, View } from '../game/session';
import { icon } from './icons';

const BTN_ORDER: Record<string, Read[]> = { mid: ['DRIVE', 'WIDE', 'LONG'], attack: ['SPLIT', 'FINISH', 'HOLD'], defend: ['SPLIT', 'FINISH', 'HOLD'] };
const DEFEND_LABEL: Record<string, string> = { SPLIT: 'BLOCK SPLIT', FINISH: 'BLOCK SHOT', HOLD: 'STAY SET' };

export interface HudCallbacks { onStart(): void; onSecondHalf(): void; onAgain(): void }

export class Hud {
  private el: Record<string, HTMLElement> = {};
  private btns: HTMLButtonElement[] = [];
  private session: Session | null = null;
  private order: Read[] = BTN_ORDER.mid;
  private lastSig = '';

  constructor(private root: HTMLElement, private cb: HudCallbacks) {
    root.innerHTML = `
    <div class="app">
      <header class="top"><div class="score"><span class="teams"></span><span class="min"></span></div><div class="caption"></div><div class="intel"></div></header>
      <div class="meter"><div class="track">${'<b></b>'.repeat(7)}</div><div class="ball"></div><span class="end l">YOUR BOX</span><span class="end r">THEIR BOX</span></div>
      <main class="stage">
        <div class="phase"></div><div class="role"></div>
        <div class="versus"><div class="card you"><div class="who">YOU</div><div class="ico"></div><div class="name"></div><div class="tag"></div></div><div class="card them"><div class="who"></div><div class="ico"></div><div class="name"></div><div class="tag"></div></div></div>
        <div class="result"></div><div class="stamp"></div>
      </main>
      <div class="timer"><div class="fill"></div></div>
      <footer class="reads">${[0, 1, 2].map((i) => `<button class="btn" data-i="${i}"></button>`).join('')}</footer>
      <section class="overlay"></section>
    </div>`;
    const q = (s: string) => root.querySelector(s) as HTMLElement;
    for (const k of ['.teams', '.min', '.caption', '.intel', '.ball', '.phase', '.role', '.versus', '.card.you', '.card.them', '.result', '.stamp', '.fill', '.overlay', '.track']) this.el[k] = q(k);
    this.btns = [...root.querySelectorAll<HTMLButtonElement>('.btn')];
    this.btns.forEach((b, i) => b.addEventListener('click', () => this.press(i)));
    window.addEventListener('keydown', (e) => {
      const map: Record<string, number> = { '1': 0, '2': 1, '3': 2, ArrowLeft: 0, ArrowUp: 1, ArrowRight: 2 };
      if (e.key in map) { e.preventDefault(); this.press(map[e.key]); }
    });
  }

  bind(session: Session): () => void {
    this.session = session;
    this.lastSig = '';
    return session.subscribe((v) => this.render(v));
  }

  private press(i: number): void {
    const read = this.order[i];
    if (read && this.session) this.session.pick(read);
  }

  private render(v: View): void {
    const e = this.el;
    const me = v.userSide; const them = me === 'home' ? 'away' : 'home';
    e['.teams'].textContent = `${short(v.youName)} ${v.match.score[me]} – ${v.match.score[them]} ${short(v.themName)}`;
    e['.min'].textContent = `${v.minute}'${v.added ? '+' + v.added : ''}`;
    e['.caption'].textContent = v.caption || 'Get ready';
    e['.intel'].innerHTML = [0, 1, 2].map((i) => {
      const r = v.intel[i - (3 - v.intel.length)];
      return r ? `<i title="${r}">${icon(r, 18)}</i>` : '<i class="empty"></i>';
    }).join('');
    const um = me === 'home' ? v.match.meter : -v.match.meter;
    e['.ball'].style.left = `${((um + 3) / 6) * 100}%`;
    [...e['.track'].children].forEach((c, i) => c.classList.toggle('mid', i === 3));

    // buttons
    this.order = BTN_ORDER[v.role];
    const sig = v.role + v.step + (v.locked ?? '');
    this.btns.forEach((b, i) => {
      const r = this.order[i];
      const label = v.role === 'defend' ? DEFEND_LABEL[r] : r;
      if (b.dataset.r !== r + v.role) { b.innerHTML = `${icon(r)}<span class="lbl">${label}</span>`; b.dataset.r = r + v.role; }
      b.disabled = v.step !== 'COMMIT' || !!v.locked;
      b.classList.toggle('locked', v.locked === r && v.step !== 'BROADCAST');
    });
    void sig;

    // stage
    const phaseName = v.role === 'mid' ? 'MIDFIELD' : v.role === 'attack' ? 'ATTACK' : 'DEFEND';
    e['.phase'].textContent = v.step === 'BROADCAST' ? 'WATCH' : v.step === 'COMMIT' ? (v.locked ? 'LOCKED' : 'YOUR READ') : phaseName;
    e['.role'].textContent = v.step === 'COMMIT' && !v.locked ? `${phaseName} · pick before the clock runs out` : v.step === 'BROADCAST' ? phaseName : '';
    const showReveal = v.step === 'REVEAL' || v.step === 'CONSEQUENCE';
    e['.versus'].classList.toggle('on', showReveal && !!v.reveal);
    if (v.reveal) {
      fill(e['.card.you'], 'YOU', v.reveal.you, v.role);
      fill(e['.card.them'], v.themName, v.reveal.them, v.role === 'attack' ? 'defend' : v.role === 'defend' ? 'attack' : 'mid');
      const w = v.youWon;
      e['.card.you'].className = `card you ${w === true ? 'win' : w === false ? 'lose' : 'same'}`;
      e['.card.them'].className = `card them ${w === false ? 'win' : w === true ? 'lose' : 'same'}`;
      e['.card.you'].querySelector('.tag')!.textContent = w === true ? 'WON' : w === false ? 'LOST' : 'SAME';
      e['.card.them'].querySelector('.tag')!.textContent = w === false ? 'WON' : w === true ? 'LOST' : 'SAME';
    }
    e['.result'].textContent = v.step === 'CONSEQUENCE' ? v.resultText : '';
    e['.stamp'].textContent = v.step === 'CONSEQUENCE' && v.stamp ? v.stamp : '';

    // timer
    const f = e['.fill'];
    if (v.step === 'COMMIT') { const p = v.timeLeftMs / v.commitMs; f.style.width = `${p * 100}%`; f.classList.toggle('low', v.timeLeftMs <= 2000 && !v.locked); }
    else { f.style.width = v.step === 'BROADCAST' ? '100%' : '0%'; f.classList.remove('low'); }

    this.overlay(v);
  }

  private overlay(v: View): void {
    const o = this.el['.overlay'];
    const on = v.step === 'IDLE' || v.step === 'HALF_TIME' || v.step === 'FULL_TIME';
    o.classList.toggle('on', on);
    if (!on) return;
    const key = v.step + (v.summary?.turns ?? '');
    if (o.dataset.k === key) return;
    o.dataset.k = key;
    if (v.step === 'IDLE') {
      o.innerHTML = `<h1>ZAP FC</h1><p>Every big moment is a bluff. Pick your read before the clock runs out. No skill, only the decision.</p>
        <div class="mix"><b>OPPONENT</b><br>${v.themName} · ${v.themStyle}</div><button class="cta">KICK OFF</button>`;
      o.querySelector('.cta')!.addEventListener('click', () => this.cb.onStart());
    } else if (v.summary) {
      const s = v.summary;
      const line = (r: Record<string, number>) => Object.entries(r).map(([k, n]) => `${k} ${n}`).join(' · ') || '–';
      const half = v.step === 'HALF_TIME';
      const verdict = s.score.you > s.score.them ? 'YOU WIN' : s.score.you < s.score.them ? 'YOU LOSE' : 'DRAW';
      o.innerHTML = `<h2>${half ? 'HALF-TIME' : verdict}</h2><div class="big">${s.score.you} – ${s.score.them}</div>
        <div class="mix"><b>YOUR READS</b><br>${line(s.youReads)}<br><b>${v.themName}</b><br>${line(s.themReads)}</div>
        <button class="cta">${half ? 'SECOND HALF' : 'PLAY AGAIN'}</button>`;
      o.querySelector('.cta')!.addEventListener('click', () => (half ? this.cb.onSecondHalf() : this.cb.onAgain()));
    }
  }
}

function short(n: string): string { return n === 'ZAP FC' ? 'ZAP' : n.split(' ')[0]; }

function fill(card: HTMLElement, who: string, read: Read, role: string): void {
  card.querySelector('.who')!.textContent = who;
  card.querySelector('.ico')!.innerHTML = icon(read, 40);
  card.querySelector('.name')!.textContent = role === 'defend' ? DEFEND_LABEL[read] : read;
}
