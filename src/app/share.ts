/** Shareable result cards, drawn on a canvas (1080 x 1350) so they can be posted as pictures. */
import { crest } from '../hud/crest';
import type { LeagueClub } from '../data/ecosystems';
import { toast } from './ui';

export interface CardData { club: LeagueClub; kicker: string; big: string; sub: string; stats: [string, string][]; table: { pos: number; name: string; pts: number; you: boolean }[]; footer: string }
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
