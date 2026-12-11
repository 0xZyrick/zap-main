/** Play-card art on the kit's half pitch. Attack: solid runs and arrowheads. Defence: dashed runs and bar ends. */
import { pitchHalf } from '../kit/art';
const man = (x: number, y: number) => `<circle class="man" cx="${x}" cy="${y}" r="3.6"/>`;
const foe = (x: number, y: number) => `<path class="def" d="M${x - 3} ${y - 3}l6 6M${x + 3} ${y - 3}l-6 6"/>`;
const D: Record<string, { name: string; cue: string; art: string }> = {
  DRIVE: { name: 'Drive', cue: 'Break the line', art: `${foe(27, 25)}${foe(53, 25)}<path class="path" d="M40 43V19"/><path class="head" d="M40 9l8 12H32z"/>${man(40, 44)}` },
  WIDE: { name: 'Wide', cue: 'Play it safe', art: `${foe(36, 24)}${foe(48, 34)}<path class="path" d="M24 43C28 31 52 38 60 23"/><path class="head" d="M65 12l1 16-13-6z"/>${man(23, 44)}` },
  LONG: { name: 'Long', cue: 'Go over the top', art: `${foe(32, 28)}${foe(46, 30)}<path class="path" d="M15 43Q18 8 52 15"/><path class="head" d="M65 17l-15 7 2-17z"/>${man(14, 44)}` },
  FINISH: { name: 'Finish', cue: 'Take the shot', art: `${foe(29, 22)}<path class="path" d="M40 43V18"/><path class="head" d="M40 8l8 12H32z"/><circle class="ball" cx="40" cy="5" r="3"/>${man(40, 44)}` },
  SPLIT: { name: 'Split', cue: 'Slip a runner in', art: `${foe(33, 30)}${foe(50, 38)}<path class="path" d="M21 43L50 21"/><path class="head" d="M62 12l-6 17-11-13z"/><path class="path run" d="M64 44V30"/>${man(20, 44)}${man(64, 44)}` },
  HOLD: { name: 'Hold', cue: 'Draw him out', art: `${foe(40, 14)}<path class="path" d="M46 43C64 44 62 25 47 27"/><path class="head" d="M39 28l10-7v14z"/>${man(40, 44)}` },
  PRESS: { name: 'Press', cue: 'Close him down', art: `<path class="path dash" d="M16 43L33 23M64 43L47 23"/><path class="path" d="M28 19l10 8M52 19l-10 8"/>${foe(40, 14)}${man(16, 44)}${man(64, 44)}` },
  COVER: { name: 'Cover', cue: 'Hold your shape', art: `<path class="path dash" d="M10 27H70"/><path class="path dash" d="M10 40H70"/>${foe(40, 13)}${man(22, 27)}${man(58, 27)}${man(40, 40)}` },
  DROP: { name: 'Drop', cue: 'Protect the box', art: `<path class="path dash" d="M26 22V34M54 22V34M40 28V39"/><path class="path" d="M20 37h12M48 37h12M34 42h12"/>${foe(40, 9)}${man(26, 20)}${man(54, 20)}${man(40, 26)}` },
};
export const DEFENCE = ['PRESS', 'COVER', 'DROP'];
export const readName = (r: string) => D[r]?.name ?? r;
export const readCue = (r: string) => D[r]?.cue ?? '';
export const diagram = (r: string) => `<svg class="dia" viewBox="0 0 80 52" aria-hidden="true">${pitchHalf()}${D[r]?.art ?? ''}</svg>`;
/** Small filled tier icons: win star, loss cross, neutral dash. */
export const TIER_ICON = {
  win: '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M12 2l3 6.5 7 .9-5.1 4.9 1.3 7L12 18l-6.2 3.3 1.3-7L2 9.4l7-.9z" fill="currentColor"/></svg>',
  lose: '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M5 8.5L8.5 5 12 8.5 15.5 5 19 8.5 15.5 12 19 15.5 15.5 19 12 15.5 8.5 19 5 15.5 8.5 12z" fill="currentColor"/></svg>',
  same: '<svg viewBox="0 0 24 24" width="22" height="22"><rect x="4" y="10" width="16" height="4" rx="2" fill="currentColor"/></svg>',
};
