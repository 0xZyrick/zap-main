import './moment.css';
import { resolveClubs } from '../data/ecosystems';
import { crest as rawCrest, type Club } from './crest';
import { compareReads } from './compare';
import { diagram, readCue, readName, TIER_ICON, DEFENCE } from './diagrams';
import { pitchFull } from '../kit/art';
import { icon } from './icons';

type Tone = 'win' | 'lose' | 'same' | '';
const sentence = (s: string) => s.toLowerCase().replace(/(^|[.!?]\s+)(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase());
const { you: YOU, them: THEM } = resolveClubs();
const lum = (h: string) => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); return 0.299 * r + 0.587 * g + 0.114 * b; };
/** Light club colours get dark type and a dark crest outline so they stay readable on their own colour. */
const ink = (h: string) => (lum(h) > 150 ? '#0B1428' : '#FFFFFF'), crest = (c: Club, size: number) => rawCrest(lum(c.color) > 200 ? { ...c, color: '#0B1428' } : c, size);
const READ_UI: Record<string, { label: string; tag: string; icon: string }> = {
  LONG: { label: 'Long', tag: 'Direct', icon: '<path d="M5 19 19 5M8 5h11v11"/>' },
  DRIVE: { label: 'Drive', tag: 'Forward', icon: '<path d="M12 20V4m-7 7 7-7 7 7"/>' },
  WIDE: { label: 'Wide', tag: 'Space', icon: '<path d="M4 12h16m-7-7 7 7-7 7"/>' },
  COVER: { label: 'Cover', tag: 'Protect', icon: '<path d="M12 3 20 6v5c0 5-3.5 8-8 10-4.5-2-8-5-8-10V6z"/>' },
  PRESS: { label: 'Press', tag: 'Close', icon: '<path d="M4 12h16m-7-7 7 7-7 7M4 6l6 6-6 6"/>' },
  DROP: { label: 'Drop', tag: 'Recover', icon: '<path d="M12 4v16m-7-7 7 7 7-7"/>' },
};

/** Matchday Print HUD. Same public calls as before, new look: scorebug, field strip, last-three tray, play cards, reveal flip, tag, plate, goal moment. */
export class MomentHud {
  private $: Record<string, HTMLElement> = {}; private btns: HTMLButtonElement[] = []; private targetNodes = new Map<string, HTMLElement>(); private targetKey = ''; private activeRead: string | null = null; private lastWhole = -1; private tagTimer = 0; private plateTimer = 0;
  onPick: (r: string) => void = () => {};
  onHover: (r: string | null) => void = () => {};
  onEnd: () => void = () => {};
  constructor(root: HTMLElement, order: string[], debug: boolean, onOpp: (r: string | null) => void) {
    document.documentElement.style.setProperty('--you', YOU.color); document.documentElement.style.setProperty('--them', THEM.color);
    root.innerHTML = `<div class="frame">
      <div class="wipe" id="wipe"></div>
      <header class="top">
        <div class="comp"><span class="kicker">${new URLSearchParams(location.search).has('free') ? 'Free play' : `Matchday ${String(Number(new URLSearchParams(location.search).get('md') ?? 1)).padStart(2, '0')}`}</span><span>${new URLSearchParams(location.search).has('free') ? `Match ${new URLSearchParams(location.search).get('md') ?? 1}` : 'Starknet League'}</span></div>
        <div class="scorebug">
          <div class="club you tx-mesh" style="--c:${YOU.color};color:${ink(YOU.color)}">${crest(YOU, 34)}<span class="code">${YOU.code}</span></div>
          <div class="score" id="sy">0</div>
          <div class="clock" id="clock">0'</div>
          <div class="score" id="st">0</div>
          <div class="club them tx-mesh" style="--c:${THEM.color};color:${ink(THEM.color)}">${crest(THEM, 34)}<span class="code">${THEM.code}</span></div>
        </div>
        <div class="subrow">
          <div class="fieldbox"><div class="field" id="field"><svg viewBox="0 0 100 64" preserveAspectRatio="none">${pitchFull()}</svg><i class="ball" id="fball"></i></div><div class="mom" id="mom">Momentum 0</div><div class="mission" id="mission"><span>MISSION</span><b id="missionText"></b></div></div>
          <div class="traybox"><div class="traylbl">Their last reads</div><div class="tray" id="tray"></div></div>
        </div>
      </header>
      <div class="targets" id="targets" aria-hidden="true"></div>
      ${debug ? `<div class="debug" id="debug">${['AUTO', 'LONG', 'DRIVE', 'WIDE', 'PRESS', 'COVER', 'FINISH', 'SPLIT'].map(l => `<button data-o="${l}" class="${l === 'AUTO' ? 'on' : ''}">${l}</button>`).join('')}</div>` : ''}
      <div class="reveal" id="reveal"></div>
      <div class="tag" id="tag"></div><div class="delta" id="delta"></div>
      <div class="plate" id="plate"></div><div class="moment" id="moment"></div>
      <div class="timer" id="timer"><div class="tcol"><span class="kicker" id="tprompt">Pick your read</span><div class="bar"><i id="timerFill"></i></div></div><b id="timerNum">5</b></div>
      <footer class="cards" id="reads"></footer>
      <div class="burst" id="burst"></div>
      <div class="replay" id="replay"><i class="bar t"></i><i class="bar b"></i><div class="rtag" id="rtag"></div><button class="skip" id="skip">Skip</button></div>
      <button class="endbtn" id="endbtn" aria-label="Simulate the rest of the match" title="Simulate the rest of the match. The remaining turns are played out instantly (your picks are made at random), so a lead cannot be banked by leaving early. The full-time score still counts for the league."><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5v14l9-7zM12 5v14l9-7z" fill="currentColor"/></svg><span>Sim to end</span></button>
      <div class="banner" id="banner"></div>
    </div>`;
    root.querySelectorAll<HTMLElement>('[id]').forEach(e => (this.$[e.id] = e));
    root.querySelectorAll<HTMLButtonElement>('.debug button').forEach(b => b.addEventListener('click', () => { root.querySelectorAll('.debug button').forEach(x => x.classList.remove('on')); b.classList.add('on'); onOpp(b.dataset.o === 'AUTO' ? null : b.dataset.o!); }));
    window.addEventListener('keydown', e => { const k = this.btns[Number(e.key) - 1]?.dataset.r; if (k && !this.btns[Number(e.key) - 1].disabled) this.onPick(k); });
    let armed = 0; const eb = this.$.endbtn; eb.addEventListener('click', () => { if (!armed) { eb.classList.add('arm'); eb.querySelector('span')!.textContent = 'Tap again'; armed = window.setTimeout(() => { armed = 0; eb.querySelector('span')!.textContent = 'Sim to end'; eb.classList.remove('arm'); }, 2500); return; } window.clearTimeout(armed); this.onEnd(); });
    this.setReads(order); this.enable(false); this.intel([]);
  }
  setReads(order: string[]): void {
    const f = this.$.reads, def = order.some(r => DEFENCE.includes(r)); f.classList.remove('has-lock'); f.classList.toggle('def', def);
    this.activeRead = order.includes('DRIVE') ? 'DRIVE' : null;
    f.innerHTML = order.map((r, i) => { const ui = READ_UI[r] ?? { label: readName(r), tag: readCue(r), icon: '<circle cx="12" cy="12" r="8"/>' }; return `<button class="card${r === this.activeRead ? ' active' : ''}" data-r="${r}" aria-label="${i + 1} ${ui.label}: ${ui.tag}" title="${readCue(r)}"><span class="key">${i + 1}</span><svg class="intent-icon" viewBox="0 0 24 24" aria-hidden="true">${ui.icon}</svg><span class="intent"><span class="name">${ui.label}</span><span class="cue">${ui.tag}</span></span></button>`; }).join('');
    this.btns = [...f.querySelectorAll<HTMLButtonElement>('.card')]; this.btns.forEach(b => {
      b.addEventListener('click', () => { this.activate(b.dataset.r!); this.onPick(b.dataset.r!); });
      b.addEventListener('mouseenter', () => { this.activate(b.dataset.r!); this.onHover(b.dataset.r!); });
      b.addEventListener('mouseleave', () => this.onHover(null));
      b.addEventListener('focus', () => this.activate(b.dataset.r!));
      b.addEventListener('blur', () => this.onHover(null));
    });
  }
  private activate(read: string): void {
    this.activeRead = read;
    this.btns.forEach(b => b.classList.toggle('active', b.dataset.r === read));
    this.targetNodes.forEach((node, key) => node.classList.toggle('active', key === read));
  }
  /** Tiny world-anchored numbers connect attack choices to their target players. */
  targetBadges(items: { read: string; number: number; x: number; y: number }[]): void {
    const key = items.map(x => `${x.read}:${x.number}`).join('|'), layer = this.$.targets;
    if (key !== this.targetKey) {
      this.targetKey = key; this.targetNodes.clear(); layer.replaceChildren();
      for (const item of items) {
        const node = document.createElement('span'); node.className = 'target-badge'; node.textContent = String(item.number);
        layer.appendChild(node); this.targetNodes.set(item.read, node);
      }
    }
    for (const item of items) {
      const node = this.targetNodes.get(item.read); if (!node) continue;
      node.style.left = `${Math.max(3, Math.min(97, item.x * 100))}%`;
      node.style.top = `${Math.max(7, Math.min(84, item.y * 100))}%`;
      node.classList.toggle('active', item.read === this.activeRead);
    }
  }
  enable(on: boolean): void { this.btns.forEach(b => { b.disabled = !on; if (on) b.classList.remove('locked'); }); this.$.reads.classList.remove('has-lock'); }
  lock(r: string): void { this.activate(r); this.btns.forEach(b => { b.disabled = true; b.classList.toggle('locked', b.dataset.r === r); }); this.$.reads.classList.add('has-lock'); }
  scoreboard(you: number, them: number, minute: string): void { this.$.sy.textContent = String(you); this.$.st.textContent = String(them); this.$.clock.textContent = minute; }
  score(t: string): void { const n = t.match(/\d+/g); if (n && n.length >= 2) { this.$.sy.textContent = n[0]; this.$.st.textContent = n[1]; } }
  minute(t: string): void { this.$.clock.textContent = t; }
  /** Ball position on the field strip: x 0 (your goal) to 1 (theirs), zone left/centre/right. Display only. */
  field(x: number, zone: 'LEFT' | 'CENTER' | 'RIGHT'): void { const b = this.$.fball; b.style.left = `${8 + x * 84}%`; b.style.top = zone === 'LEFT' ? '28%' : zone === 'RIGHT' ? '72%' : '50%'; }
  momentum(v: number): void { this.$.mom.textContent = `Momentum ${v > 0 ? '+' : ''}${v}`; }
  mission(text: string | null): void { this.$.missionText.textContent = text ?? ''; this.$.mission.classList.toggle('on', !!text); }
  meter(v: number): void { void v; }
  /** The instruction sits in the timer row, so no large plate covers your player while you choose. */
  prompt(text: string): void { window.clearTimeout(this.plateTimer); this.$.plate.classList.remove('on'); this.$.tprompt.textContent = text; }
  intel(h: string[]): void {
    this.$.tray.innerHTML = h.length ? h.slice(-3).map(r => `<div class="mini" title="${readName(r)}">${icon(r, 18)}<span>${readName(r)}</span></div>`).join('') : '<div class="none">None yet</div>';
  }
  caption(t: string, tone: Tone = '', club: 'you' | 'them' = 'you', ms = 2400): void {
    const p = this.$.plate, c = club === 'you' ? YOU : THEM; window.clearTimeout(this.plateTimer);
    p.innerHTML = `<div class="tab" style="--c:${c.color}">${crest(c, 30)}</div><div class="txt">${sentence(t)}</div>`; p.dataset.tone = tone;
    p.classList.remove('on'); void p.offsetWidth; p.classList.add('on'); this.plateTimer = window.setTimeout(() => p.classList.remove('on'), ms);
  }
  timer(frac: number | null, secs = 5): void {
    const t = this.$.timer; t.classList.toggle('on', frac !== null); if (frac === null) return;
    (this.$.timerFill as HTMLElement).style.transform = `scaleX(${Math.max(0, frac)})`; const whole = Math.ceil(Math.max(0, frac) * secs);
    this.$.timerNum.textContent = String(whole); t.classList.toggle('low', whole <= 3);
    if (whole !== this.lastWhole) { this.lastWhole = whole; if (whole <= 3) { this.$.timerNum.style.animation = 'none'; void this.$.timerNum.offsetWidth; this.$.timerNum.style.animation = ''; } }
  }
  /** Both cards flip face-up; the winner lifts, the loser drops. verdict says who won the pairing (display only). */
  reveal(on: boolean, you?: string, them?: string, verdict: 'you' | 'them' | 'even' = 'even', explanation = ''): void {
    const r = this.$.reveal; r.classList.toggle('on', on); if (!on || !you || !them) { r.innerHTML = ''; return; }
    const result = (who: 'you' | 'them') => verdict === 'even' ? 'EVEN' : verdict === who ? 'WON' : 'LOST';
    const summary = verdict === 'even' ? 'READS DRAW' : verdict === 'you' ? 'YOUR READ WINS' : 'THEIR READ WINS';
    const col = (who: 'you' | 'them', read: string, c: Club) => `<div class="rcol ${verdict === 'even' ? 'even' : verdict === who ? 'win' : 'lose'}"><div class="rcard" style="--c:${c.color}"><div class="front">${diagram(read)}<span class="name">${readName(read)}</span></div><div class="back grain">${crest(c, 56)}</div></div><div class="rplate"><b class="rverdict">${result(who)}</b><span>${who === 'you' ? 'YOU' : 'THEM'} · ${c.code}</span></div></div>`;
    r.innerHTML = `<div class="rsummary ${verdict}">${summary}</div>${explanation ? `<div class="rwhy">${sentence(explanation)}</div>` : ''}${col('you', you, YOU)}${col('them', them, THEM)}`;
  }
  /** Tag: duel won or lost, a solid chip with icon and one word, under 1 second. pos is the anchor on screen as 0..1 fractions. */
  stamp(on: boolean, tone: Tone = 'same', text = '', sub = '', pos?: { x: number; y: number }): void {
    const g = this.$.tag; window.clearTimeout(this.tagTimer); g.className = 'tag'; if (!on) return; void sub;
    const t = tone || 'same'; g.innerHTML = `${TIER_ICON[t as 'win']}<span>${text}</span>`;
    const p = pos ?? { x: 0.5, y: 0.3 }; g.style.left = `${p.x * 100}%`; g.style.top = `${p.y * 100}%`; void g.offsetWidth; g.className = `tag on ${t}`;
    this.tagTimer = window.setTimeout(() => (g.className = 'tag'), 950);
  }
  gain(on: boolean, text = '', tone: Tone = ''): void { const d = this.$.delta; void tone; d.className = `delta ${on ? 'on' : ''}`; d.textContent = text; d.style.top = 'calc(32% + 40px)'; }
  /** Goal moment: full-width lower third. */
  moment(on: boolean, o: { club: 'you' | 'them'; minute: string; score: string; verdict: 'you' | 'them' } = { club: 'you', minute: '', score: '', verdict: 'you' }): void {
    const m = this.$.moment; m.className = 'moment'; if (!on) return; const c = o.club === 'you' ? YOU : THEM;
    m.innerHTML = `<div class="tab" style="--c:${c.color}">${crest(c, 56)}</div><div class="big"><span class="g">Goal</span><span class="s">${c.name} · ${o.minute}</span></div><div class="sc">${o.score}</div>`; void m.offsetWidth; m.className = 'moment on';
  }
  banner(title: string, sub = '', button = '', onButton: () => void = () => {}, score = '', extra = ''): void {
    const b = this.$.banner; b.className = `banner ${title ? 'on' : ''}`;
    b.innerHTML = title ? `<div class="card2"><div class="big">${sentence(title)}</div>${score ? `<div class="sc">${score}</div>` : ''}<div class="sub">${sub}</div>${extra}${button ? `<button class="go">${button}</button>` : ''}</div>` : '';
    b.querySelector('.go')?.addEventListener('click', onButton);
  }
  /** Goal burst: one gold star and six small ones, only when you score. Gold is reserved for wins. */
  burst(on: boolean): void {
    const b = this.$.burst; b.className = 'burst'; b.innerHTML = ''; if (!on) return;
    const star = (c: string) => `<svg viewBox="0 0 24 24" class="${c}"><path d="M12 2l3 6.5 7 .9-5.1 4.9 1.3 7L12 18l-6.2 3.3 1.3-7L2 9.4l7-.9z" fill="currentColor"/></svg>`;
    b.innerHTML = star('big') + Array.from({ length: 6 }).map((_, i) => `<span class="sm" style="--a:${i * 60 + 30}deg">${star('')}</span>`).join('');
    void b.offsetWidth; b.className = 'burst on'; window.setTimeout(() => (b.className = 'burst'), 1300);
  }
  /** Goal replay: letterbox bars, a Replay tag in the scoring club's colour, and a Skip button. */
  replay(on: boolean, club: 'you' | 'them' = 'you', onSkip: () => void = () => {}): void {
    const r = this.$.replay, c = club === 'you' ? YOU : THEM; r.classList.toggle('on', on); r.closest('.frame')?.classList.toggle('replaying', on); if (!on) return;
    this.$.rtag.style.setProperty('--c', c.color); this.$.rtag.innerHTML = `${crest(c, 28)}<span>Replay</span>`; this.$.skip.onclick = onSkip;
  }
  /** Post-match comparison: how often each side played each read. Solid bars in club colours. */
  static compare(you: string[], them: string[], Y: Club = YOU, T: Club = THEM): string { return compareReads(you, them, Y, T); }
  wipe(): void { const w = this.$.wipe; w.classList.remove('on'); void w.offsetWidth; w.classList.add('on'); }
}
export const CLUBS = { you: YOU, them: THEM };
