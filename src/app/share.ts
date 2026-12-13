/** Shareable result cards, drawn on a canvas (1080 x 1350) so they can be posted as pictures. */
import { crest } from '../hud/crest';
import type { LeagueClub } from '../data/ecosystems';
import type { SponsorTag } from '../challenges/scenarios';
import { toast } from './ui';

export interface CardData { club: LeagueClub; kicker: string; big: string; sub: string; stats: [string, string][]; table: { pos: number; name: string; pts: number; you: boolean }[]; footer: string }
/** The MATCH REPORT card: one sharp verdict, the score, the two signals and the dare-a-friend banner. */
export interface MatchCardData {
  matchId: string; club: LeagueClub; opp: LeagueClub; you: number; them: number;
  kicker: string; headline: string; sub?: string;
  readsWon: number; readsTotal: number; momentumPeak: number; keyRead?: string; formation?: string;
  word?: 'win' | 'draw' | 'loss'; sponsor?: SponsorTag; challenge?: { slug: string; label: string; won: boolean };
}
const D = '"Barlow Condensed", "Arial Narrow", sans-serif';
const img = (svg: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ').replace(/var\(--display\)/g, 'Arial Narrow, sans-serif'))}`; });

export async function drawCard(d: CardData): Promise<HTMLCanvasElement> {
  await Promise.race([document.fonts.load(`italic 800 80px "Barlow Condensed"`), new Promise(r => setTimeout(r, 800))]).catch(() => {});
  const cv = document.createElement('canvas'); cv.width = 1080; cv.height = 1350; const c = cv.getContext('2d')!;
  const text = (t: string, x: number, y: number, size: number, colour: string, align: CanvasTextAlign = 'center', max = 960) => { c.font = `italic 800 ${size}px ${D}`; c.fillStyle = colour; c.textAlign = align; c.fillText(t, x, y, max); };
  c.fillStyle = '#0B1428'; c.fillRect(0, 0, 1080, 1350);
  c.fillStyle = d.club.color; c.beginPath(); c.moveTo(0, 0); c.lineTo(1080, 0); c.lineTo(1080, 430); c.lineTo(0, 540); c.fill();
  c.fillStyle = '#0B1428'; c.fillRect(40, 40, 1000, 86);
  text('ZAP · STARKNET LEAGUE', 70, 100, 46, '#FFFFFF', 'left'); text(d.kicker.toUpperCase(), 1010, 100, 46, '#A3F522', 'right', 420);
  c.drawImage(await img(crest(d.club, 260)), 410, 160, 260, 260);
  text(d.big.toUpperCase(), 540, 660, 150, '#FFFFFF'); text(d.sub.toUpperCase(), 540, 730, 52, '#A3F522');
  const w = 1000 / d.stats.length;
  d.stats.forEach(([label, value], i) => { const x = 40 + w * i; c.fillStyle = '#1A2A4D'; c.fillRect(x + 6, 770, w - 12, 150); text(value, x + w / 2, 856, 76, '#FFFFFF', 'center', w - 24); text(label.toUpperCase(), x + w / 2, 900, 28, '#9AA7BC', 'center', w - 24); });
  d.table.forEach((r, i) => { const y = 950 + i * 66; c.fillStyle = r.you ? '#A3F522' : '#101C38'; c.fillRect(40, y, 1000, 60); const ink = r.you ? '#0B1428' : '#FFFFFF'; text(String(r.pos), 90, y + 44, 40, ink); text(r.name, 150, y + 44, 40, ink, 'left'); text(`${r.pts} PTS`, 1010, y + 44, 40, ink, 'right'); });
  text(d.footer, 540, 1318, 30, '#9AA7BC');
  return cv;
}
/** Share sheet where the device has one, otherwise save the picture. */
export async function shareCard(d: CardData, message: string): Promise<void> {
  try {
    const cv = await drawCard(d), blob = await new Promise<Blob | null>(r => cv.toBlob(r, 'image/png'));
    if (!blob) throw new Error('no image');
    const file = new File([blob], 'zap-starknet-league.png', { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], text: message }); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); window.setTimeout(() => URL.revokeObjectURL(a.href), 2000); toast('Card saved to your downloads');
  } catch (e) { if ((e as Error).name !== 'AbortError') toast('Could not make the card'); }
}

/* ---------- the match report card (1080 x 1350), plus the /vs link ---------- */

const b64 = (s: string): string => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s: string): string => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));
/** Compact URL payload: the recipient's device renders the card from the link alone — no backend, no account. */
export function matchPayload(d: MatchCardData): string {
  return b64(JSON.stringify({ i: d.matchId, c: d.club.id, o: d.opp.id, y: d.you, t: d.them, k: d.kicker, h: d.headline, s: d.sub ?? '', rw: d.readsWon, rt: d.readsTotal, mp: d.momentumPeak, kr: d.keyRead ?? '', f: d.formation ?? '', sc: d.challenge?.slug ?? '', sw: d.challenge ? (d.challenge.won ? 1 : 0) : -1 }));
}
/** Rebuild a card from a link payload: the club ids come from the payload, the passed clubs only fill
 *  in display fields — the /vs page then resolves the real crests via clubById. */
export function cardFromPayload(p: string, club: LeagueClub, opp: LeagueClub): MatchCardData {
  const j = JSON.parse(unb64(p)) as Record<string, string | number>;
  return { matchId: String(j.i), club: { ...club, id: String(j.c) }, opp: { ...opp, id: String(j.o) }, you: Number(j.y), them: Number(j.t), kicker: String(j.k), headline: String(j.h), sub: String(j.s) || undefined, readsWon: Number(j.rw), readsTotal: Number(j.rt), momentumPeak: Number(j.mp), keyRead: String(j.kr) || undefined, formation: String(j.f) || undefined, challenge: String(j.sc) ? { slug: String(j.sc), label: '', won: Number(j.sw) === 1 } : undefined };
}
/** The share URL uses a clean /vs/[id] path on both Vercel and the Vite dev server. */
export function shareUrl(d: MatchCardData): string {
  return `${location.origin}/vs/${encodeURIComponent(d.matchId)}?d=${matchPayload(d)}`;
}
const outcomeWord = (y: number, t: number) => (y > t ? 'VICTORY' : y < t ? 'DEFEAT' : 'DRAW');
const wrap = (c: CanvasRenderingContext2D, t: string, max: number): string[] => {
  const words = t.toUpperCase().split(' '), lines: string[] = [];
  let line = '';
  for (const w of words) { const tryline = line ? `${line} ${w}` : w; if (c.measureText(tryline).width > max && line) { lines.push(line); line = w; } else line = tryline; }
  if (line) lines.push(line); return lines.slice(0, 2);
};

/** The MATCH REPORT poster: dark pitch, lime accents, verdict headline, score, two signals, dare-a-friend banner. */
export async function drawMatchCard(d: MatchCardData): Promise<HTMLCanvasElement> {
  await Promise.race([document.fonts.load(`italic 800 80px "Barlow Condensed"`), new Promise(r => setTimeout(r, 800))]).catch(() => {});
  const cv = document.createElement('canvas'); cv.width = 1080; cv.height = 1350; const c = cv.getContext('2d')!;
  const font = (size: number, italic = true) => { c.font = `${italic ? 'italic ' : ''}800 ${size}px ${D}`; };
  const text = (t: string, x: number, y: number, size: number, colour: string, align: CanvasTextAlign = 'center', italic = true, spacing = 0) => {
    font(size, italic); c.fillStyle = colour; c.textAlign = align;
    if (!spacing) { c.fillText(t, x, y); return; }
    // letter-spaced small caps for kickers
    const chars = [...t], w0 = chars.reduce((a, ch) => a + c.measureText(ch).width + spacing, 0) - spacing;
    let cx = align === 'center' ? x - w0 / 2 : align === 'right' ? x - w0 : x;
    c.textAlign = 'left';
    for (const ch of chars) { c.fillText(ch, cx, y); cx += c.measureText(ch).width + spacing; }
  };
  // night pitch: navy base, a faint mown-stripe band behind the banner, two lime corner slashes
  c.fillStyle = '#0B1428'; c.fillRect(0, 0, 1080, 1350);
  c.save(); c.globalAlpha = 0.5;
  for (let i = 0; i < 9; i++) { c.fillStyle = i % 2 ? '#0E2113' : '#0C1B10'; c.fillRect(0, 900 + i * 50, 1080, 50); }
  c.restore();
  c.fillStyle = '#A3F522'; c.save(); c.translate(0, 0); c.beginPath(); c.moveTo(0, 0); c.lineTo(190, 0); c.lineTo(0, 90); c.fill(); c.restore();
  c.beginPath(); c.moveTo(1080, 1350); c.lineTo(890, 1350); c.lineTo(1080, 1260); c.fill();
  // masthead
  text('ZAP', 70, 104, 54, '#A3F522', 'left'); text('MATCH REPORT', 210, 104, 34, '#FFFFFF', 'left', true, 4);
  text('STARKNET LEAGUE', 1010, 104, 30, '#9AA7BC', 'right', true, 4);
  c.fillStyle = '#2A3550'; c.fillRect(40, 134, 1000, 3);
  text(d.kicker.toUpperCase(), 540, 196, 40, '#A3F522', 'center', true, 6);
  // verdict headline (up to two lines)
  font(84); const lines = wrap(c, d.headline, 940);
  let hy = 330;
  for (const ln of lines) { text(ln, 540, hy, 84, '#FFFFFF'); hy += 96; }
  if (d.sub) text(d.sub, 540, hy + 8, 38, '#9AA7BC', 'center', false);
  // scoreline
  c.drawImage(await img(crest(d.club, 190)), 160, 560, 190, 190);
  c.drawImage(await img(crest(d.opp, 190)), 730, 560, 190, 190);
  text(`${d.you} – ${d.them}`, 540, 690, 170, '#FFFFFF');
  const word = d.challenge ? (d.challenge.won ? 'MISSION CERTIFIED' : 'CHALLENGE NOT CLEARED') : outcomeWord(d.you, d.them);
  font(38); const wwd = c.measureText(word).width + 56, wx = 540 - wwd / 2, wcol = d.challenge ? (d.challenge.won ? '#A3F522' : '#68758A') : d.you > d.them ? '#A3F522' : d.you < d.them ? '#68758A' : '#F1EEE4';
  c.fillStyle = wcol; c.fillRect(wx, 790, wwd, 62);
  if (d.challenge?.won) {
    c.save(); c.strokeStyle = '#0B1428'; c.lineWidth = 6; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(wx + 18, 820); c.lineTo(wx + 27, 829); c.lineTo(wx + 42, 810); c.stroke(); c.restore();
    text(word, 554, 832, 38, '#0B1428', 'center');
  } else text(word, 540, 832, 38, wcol === '#68758A' ? '#FFFFFF' : '#0B1428', 'center');
  // the two signals
  const pct = d.readsTotal ? Math.round((d.readsWon / d.readsTotal) * 100) : 0;
  const stat = (x: number, value: string, label: string) => { c.fillStyle = '#101C38'; c.fillRect(x, 906, 480, 132); text(value, x + 240, 972, 66, '#FFFFFF'); text(label, x + 240, 1016, 26, '#9AA7BC', 'center', true, 2); };
  stat(40, `${d.readsWon}/${d.readsTotal}`, `READS WON (${pct}%)`); stat(560, `+${d.momentumPeak}%`, 'MOMENTUM PEAK');
  // formation + key read
  if (d.formation) text(d.formation.toUpperCase(), 70, 1096, 32, '#9AA7BC', 'left', true, 3);
  if (d.keyRead) text(`KEY READ: ${d.keyRead.toUpperCase()}`, 1010, 1096, 32, '#A3F522', 'right', true, 3);
  // dare-a-friend banner with the /vs link
  c.fillStyle = '#A3F522'; c.fillRect(40, 1140, 1000, 130);
  text('DARE A FRIEND: BEAT MY TACTICS', 540, 1204, 48, '#0B1428');
  text(`/vs/${d.matchId}`, 540, 1248, 32, '#0B1428', 'center', false);
  // footer + optional sponsor slot
  text('ZAP FC • PLAY • PLAN • WIN', d.sponsor ? 70 : 540, 1322, 28, '#9AA7BC', d.sponsor ? 'left' : 'center', true, 3);
  if (d.sponsor) text(`${d.sponsor.name} • ${d.sponsor.tagline}`.toUpperCase(), 1010, 1322, 24, '#68758A', 'right', true, 3);
  return cv;
}
/** Share the match card: the device share sheet with the picture and the /vs link when possible. */
export async function shareMatchCard(d: MatchCardData, message: string, prepared?: { canvas: HTMLCanvasElement; file: File }): Promise<void> {
  try {
    const cv = prepared?.canvas ?? await drawMatchCard(d), blob = prepared?.file ?? await new Promise<Blob | null>(r => cv.toBlob(r, 'image/png'));
    if (!blob) throw new Error('no image');
    const url = shareUrl(d), file = prepared?.file ?? new File([blob], 'zap-match-report.png', { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], text: `${message} ${url}` }).catch(async e => { if ((e as Error).name === 'AbortError') throw e; await navigator.share({ text: `${message} ${url}` }); }); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'zap-match-report.png'; a.click(); window.setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    await copyLink(url, 'Card saved. Link copied — drop it anywhere');
  } catch (e) { if ((e as Error).name !== 'AbortError') toast('Could not make the card'); }
}
/** Download the match-report image without opening the device share sheet. */
export async function downloadMatchCard(d: MatchCardData, prepared?: { canvas: HTMLCanvasElement; file: File }): Promise<void> {
  try {
    const cv = prepared?.canvas ?? await drawMatchCard(d), blob = prepared?.file ?? await new Promise<Blob | null>(r => cv.toBlob(r, 'image/png'));
    if (!blob) throw new Error('no image');
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = 'zap-match-report.png'; a.click(); window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast('Match report card downloaded');
  } catch (e) { if ((e as Error).name !== 'AbortError') toast('Could not make the card'); }
}
/** Clipboard with a fallback (the old share flow never copied the link at all — this is the fix). */
export async function copyLink(url: string, msg = 'Link copied'): Promise<void> {
  try { await navigator.clipboard.writeText(url); toast(msg); return; } catch { /* clipboard blocked: fall through */ }
  try { const t = document.createElement('textarea'); t.value = url; t.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); toast(msg); }
  catch { toast('Copy failed — long-press the link instead'); }
}
