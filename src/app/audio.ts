/** Menu music and button clicks for the app shell. The match has its own sound inside its frame, so the music stops while you play. */
import { load } from './store';
let music: HTMLAudioElement | null = null, click: HTMLAudioElement | null = null, inMatch = false, unlocked = false;
function sync(): void {
  if (!unlocked) return;
  const on = !load().mute && !inMatch && !document.hidden;
  if (!music) { music = new Audio('/audio/menu.mp3'); music.loop = true; music.volume = 0.15; }
  if (on) void music.play().catch(() => { unlocked = false; }); else music.pause();
}
/** Browsers only allow sound after a tap, so everything starts from the first one. */
export function initAudio(): void {
  click = new Audio('/audio/click.mp3'); click.preload = 'auto';
  const first = () => { unlocked = true; sync(); };
  window.addEventListener('pointerdown', first, { capture: true }); window.addEventListener('keydown', first, { capture: true });
  window.addEventListener('click', e => { if (!(e.target as HTMLElement).closest('button') || load().mute) return; click!.currentTime = 0; void click!.play().catch(() => {}); }, { capture: true });
  document.addEventListener('visibilitychange', sync);
}
export function setInMatch(v: boolean): void { inMatch = v; sync(); }
export const refreshAudio = sync;
