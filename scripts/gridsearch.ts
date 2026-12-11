// Searches every possible 3x3 grid of win/neutral/lose for the one closest to the PDF that has no dominated or duplicate read
// in any formation matchup. Run: npx vite-node scripts/gridsearch.ts
import { PDF_GRID } from '../src/rules2/grid';
import { FORMATIONS } from '../src/rules2/formations';
import type { Base, CarrierRead, DefRead } from '../src/rules2/types';

const B: Base[] = ['win', 'neutral', 'lose'], R = { win: 2, neutral: 1, lose: 0 } as const, CH = { win: 70, neutral: 50, lose: 30 } as const;
type G = Record<string, Record<string, Base>>;
const DEF: DefRead[] = ['PRESS', 'COVER', 'DROP'];
const PHASES: Record<string, CarrierRead[]> = { midfield: ['DRIVE', 'WIDE', 'LONG'], attack: ['FINISH', 'SPLIT', 'HOLD'] };

function dominated(g: G, A: string[], D: string[]): string[] {
  const out: string[] = [];
  if (A.length >= 2 && D.length >= 2) {
    for (const r of A) for (const q of A) if (r !== q) { const ge = D.every(d => R[g[q][d]] >= R[g[r][d]]), gt = D.some(d => R[g[q][d]] > R[g[r][d]]), same = D.every(d => g[q][d] === g[r][d]); if ((ge && gt) || (same && r < q)) out.push(`${r}<${q}`); }
    for (const d of D) for (const e of D) if (d !== e) { const ge = A.every(a => R[g[a][e]] <= R[g[a][d]]), gt = A.some(a => R[g[a][e]] < R[g[a][d]]), same = A.every(a => g[a][e] === g[a][d]); if ((ge && gt) || (same && d < e)) out.push(`def ${d}<${e}`); }
  }
  return out;
}
/** Approximate mixed equilibrium by regret matching; returns attacker mix. */
function equilibrium(g: G, A: string[], D: string[], iters = 6000): number[] {
  const ra = A.map(() => 0), rd = D.map(() => 0), sa = A.map(() => 0);
  const mix = (r: number[]) => { const p = r.map(x => Math.max(0, x)), s = p.reduce((a, b) => a + b, 0); return s > 0 ? p.map(x => x / s) : p.map(() => 1 / p.length); };
  for (let t = 0; t < iters; t++) {
    const pa = mix(ra), pd = mix(rd); pa.forEach((x, i) => (sa[i] += x));
    const ua = A.map(a => D.reduce((s, d, j) => s + pd[j] * CH[g[a][d]], 0)), v = ua.reduce((s, u, i) => s + pa[i] * u, 0);
    const ud = D.map(d => A.reduce((s, a, i) => s + pa[i] * -CH[g[a][d]], 0)), vd = ud.reduce((s, u, j) => s + pd[j] * u, 0);
    ua.forEach((u, i) => (ra[i] += u - v)); ud.forEach((u, j) => (rd[j] += u - vd));
  }
  const tot = sa.reduce((a, b) => a + b, 0); return sa.map(x => x / tot);
}
const subgames = (phase: string): [string[], string[]][] => {
  const key = phase === 'midfield' ? 'mid' : 'att', out: [string[], string[]][] = [];
  const as = new Set<string>(), ds = new Set<string>();
  for (const f of Object.values(FORMATIONS)) { as.add(JSON.stringify(f[key as 'mid'])); ds.add(JSON.stringify(f.def)); }
  as.add(JSON.stringify(PHASES[phase])); ds.add(JSON.stringify(DEF));
  for (const a of as) for (const d of ds) out.push([JSON.parse(a), JSON.parse(d)]);
  return out;
};

for (const phase of ['midfield', 'attack'] as const) {
  const reads = PHASES[phase], cells = reads.flatMap(r => DEF.map(d => [r, d] as const)), subs = subgames(phase), found: { changes: number; grid: G; minP: number; bad: number }[] = [];
  const total = 3 ** 9;
  for (let n = 0; n < total; n++) {
    const g: G = {}; let x = n, changes = 0;
    for (const [r, d] of cells) { (g[r] ||= {})[d] = B[x % 3]; x = Math.floor(x / 3); if (g[r][d] !== PDF_GRID[r][d]) changes++; }
    const bad = subs.reduce((s, [A, D]) => s + dominated(g, A, D).length, 0);
    found.push({ changes, grid: g, minP: 0, bad });
  }
  found.sort((a, b) => a.bad - b.bad || a.changes - b.changes);
  const minBad = found[0].bad; const pool = found.filter(f => f.bad === minBad), minCh = pool[0].changes;
  const best = pool.filter(f => f.changes === minCh).slice(0, 400);
  for (const f of best) { const p = equilibrium(f.grid, reads, DEF); f.minP = Math.min(...p); }
  best.sort((a, b) => b.minP - a.minP);
  console.log(`\n=== ${phase}: fewest dominated/duplicate findings possible = ${minBad} (of ${subs.length} formation matchups); closest such grids change ${minCh} cells (${best.length} tie) ===`);
  const pdfBad = subs.reduce((s, [A, D]) => s + dominated(PDF_GRID as unknown as G, A, D).length, 0); console.log(`PDF grid: ${pdfBad} dominated/duplicate findings across ${subs.length} formation matchups`);
  for (const f of best.slice(0, 3)) {
    console.log(`  option, worst-used read at equilibrium ${(100 * f.minP).toFixed(0)}%:`); const p = equilibrium(f.grid, reads, DEF);
    for (const r of reads) console.log(`    ${r.padEnd(6)} ${DEF.map(d => `${d}:${f.grid[r][d].padEnd(7)}${f.grid[r][d] !== (PDF_GRID as unknown as G)[r][d] ? '*' : ' '}`).join(' ')}  used ${(100 * p[reads.indexOf(r)]).toFixed(0)}%`);
  }
}
