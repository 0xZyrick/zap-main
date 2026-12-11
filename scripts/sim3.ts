import { simulate, report, ai, random, fixed } from '../src/rules2/sim';
import { useGrid, PDF_GRID, V2_GRID } from '../src/rules2/grid';
const N = Number(process.argv[2] ?? 2000);
for (const [name, g] of [['PDF grid', PDF_GRID], ['v2 grid (3 cells changed)', V2_GRID]] as const) {
  useGrid(g); console.log(`\n######## ${name} ########`);
  console.log(report('AI vs AI', simulate(N, ai, ai)));
  console.log(report('home ALWAYS PRESS on defence vs AI', simulate(N, fixed('PRESS'), ai)));
  console.log(report('home ALWAYS COVER on defence vs AI', simulate(N, fixed('COVER'), ai)));
  const rows: string[] = [];
  for (const r of ['DRIVE', 'WIDE', 'LONG', 'FINISH', 'SPLIT'] as const) { const a = simulate(N, fixed(r), ai); rows.push(`always ${r.padEnd(6)} win ${(100 * a.homeWin / N).toFixed(0)}%  lose ${(100 * a.awayWin / N).toFixed(0)}%  goals ${(a.goalsHome / N).toFixed(2)}-${(a.goalsAway / N).toFixed(2)}`); }
  console.log('fixed attacking read vs AI:\n  ' + rows.join('\n  '));
  const r2 = simulate(N, random, ai); console.log(`random vs AI: win ${(100 * r2.homeWin / N).toFixed(0)}%  lose ${(100 * r2.awayWin / N).toFixed(0)}%`);
}
