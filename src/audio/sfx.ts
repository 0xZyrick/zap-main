/** Recorded match audio (public/audio) through Web Audio. Starts as soon as the browser allows it (otherwise on the first tap or key). ?mute=1 silences it. */
const muted = new URLSearchParams(location.search).has('mute');
const FILES = ['crowd', 'goal', 'win', 'loss', 'whistle', 'fulltime', 'click'] as const;
type Name = (typeof FILES)[number];
let ctx: AudioContext | null = null, master: GainNode, bed: GainNode, target = 0.35;
const buffers: Partial<Record<Name, AudioBuffer>> = {};
const bedLevel = () => 0.12 + 0.38 * target * target;

function boot(): void {
  if (ctx || muted) return;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext; if (!AC) return;
  ctx = new AC(); master = ctx.createGain(); master.gain.value = 0.85; master.connect(ctx.destination); bed = ctx.createGain(); bed.gain.value = 0; bed.connect(master);
  for (const n of FILES) void fetch(`/audio/${n}.mp3`).then(r => r.arrayBuffer()).then(b => ctx!.decodeAudioData(b)).then(buf => { buffers[n] = buf; if (n === 'crowd') startBed(buf); }).catch(() => { /* a missing sound never stops the match */ });
}
/** The crowd loop comes in loud for kick-off, then settles to the stadium mood. */
function startBed(buf: AudioBuffer): void {
  const s = ctx!.createBufferSource(); s.buffer = buf; s.loop = true; s.loopStart = 0.05; s.loopEnd = buf.duration - 0.05; s.connect(bed); s.start();
  const t = ctx!.currentTime; bed.gain.setValueAtTime(0, t); bed.gain.linearRampToValueAtTime(0.7, t + 0.6); bed.gain.setValueAtTime(0.7, t + 3); bed.gain.linearRampToValueAtTime(bedLevel(), t + 6);
}
boot();
['pointerdown', 'keydown'].forEach(e => window.addEventListener(e, () => { boot(); void ctx?.resume(); }, { passive: true }));

function shot(n: Name, vol = 1, at = 0): void {
  const buf = buffers[n]; if (!ctx || !buf || ctx.state !== 'running') return;
  const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = buf; g.gain.value = vol; s.connect(g); g.connect(master); s.start(ctx.currentTime + at);
}
function duck(level: number, seconds: number): void {
  if (!ctx) return; const t = ctx.currentTime; bed.gain.cancelScheduledValues(t); bed.gain.setValueAtTime(bed.gain.value, t);
  bed.gain.linearRampToValueAtTime(level, t + 0.2); bed.gain.setValueAtTime(level, t + seconds); bed.gain.linearRampToValueAtTime(bedLevel(), t + seconds + 1.2);
}

export const sfx = {
  /** Crowd bed level follows the stadium mood (0..1). */
  mood(v: number): void { target = v; if (ctx && ctx.currentTime > 6) bed.gain.setTargetAtTime(bedLevel(), ctx.currentTime, 0.4); },
  pick(): void { shot('click', 1.6); },
  /** The crowd answers a won or lost read. Stand-offs stay with the bed. */
  duel(won: boolean): void { shot(won ? 'win' : 'loss', won ? 0.6 : 0.9); },
  /** Your goal gets the full cheer, theirs the groan with a smaller cheer from their end. */
  goal(yours: boolean): void { if (yours) { shot('goal', 1); duck(0.65, 3.5); } else { shot('loss', 1); shot('goal', 0.3, 0.2); duck(0.1, 2.5); } },
  halfTime(): void { shot('whistle', 1); duck(0.1, 2); },
  fullTime(): void { shot('whistle', 1); shot('whistle', 1, 0.55); shot('fulltime', 0.85, 0.9); duck(0.05, 14); },
};
