import { readName } from './diagrams';
import type { Club } from './crest';
/** Post-match comparison: how often each side played each read, as solid bars in club colours. Styles: .cmp in moment.css and app.css. */
export function compareReads(you: string[], them: string[], Y: Club, T: Club): string {
  const onPaper = (c: Club) => { const [r, g, b] = [1, 3, 5].map(i => parseInt(c.color.slice(i, i + 2), 16)); return 0.299 * r + 0.587 * g + 0.114 * b > 190 ? '#6B6F78' : c.color; };
  const yc = onPaper(Y), tc = onPaper(T);
  const names = Array.from(new Set([...you, ...them])), n = (a: string[], r: string) => a.filter(x => x === r).length, max = Math.max(1, ...names.map(r => Math.max(n(you, r), n(them, r))));
  const row = (r: string) => `<div class="crow"><span class="cn">${readName(r)}</span><span class="cb"><i class="y" style="background:${yc};width:${(n(you, r) / max) * 100}%"></i><b>${n(you, r)}</b></span><span class="cb"><i class="t" style="background:${tc};width:${(n(them, r) / max) * 100}%"></i><b>${n(them, r)}</b></span></div>`;
  return `<div class="cmp"><div class="chead"><span></span><span style="color:${yc}">${Y.code}</span><span style="color:${tc}">${T.code}</span></div>${names.map(row).join('')}</div>`;
}
