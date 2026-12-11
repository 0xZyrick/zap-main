/** Style board (dev page, /kit.html): every piece of the ZAP visual kit on one sheet. */
import './kit.css';
import './board.css';
import { crest } from '../hud/crest';
import { diagram, readName } from '../hud/diagrams';
import { ECOSYSTEMS } from '../data/ecosystems';
import { shirt } from '../app/ui';
import { pitchFull, stadium, trophy } from './art';
import { wordmark } from '../app/wordmark';

const sec = (t: string, body: string, cls = '') => `<section class="${cls}"><h2 class="kicker">${t}</h2>${body}</section>`;
const chip = (n: string, c: string) => `<div class="chip" style="background:${c};color:${['#FFFFFF', '#F1EEE4', '#FFC93C', '#A3F522'].includes(c) ? '#0B1428' : '#F3EFE6'}"><b>${n}</b><span>${c}</span></div>`;
const mat = (n: string, use: string, cls: string, bg: string) => `<figure><div class="swatch ${cls}" style="background-color:${bg}"></div><figcaption><b>${n}</b>${use}</figcaption></figure>`;

document.getElementById('kit')!.innerHTML = `
<header><div class="logo">${wordmark()}</div><div><h1>Visual kit</h1><p>Play different: bold geometry, electric accents, dark gaming environments.</p></div></header>
${sec('Colour', `<div class="chips">${chip('Deep navy', '#0B1428')}${chip('Electric lime', '#A3F522')}${chip('White', '#FFFFFF')}${chip('Steel grey', '#68758A')}${chip('Print cream', '#F1EEE4')}${chip('Win gold', '#FFC93C')}</div>`)}
${sec('Materials', `<div class="mats">${mat('Charcoal grain', 'Backgrounds', 'tx-grain', '#20242C')}${mat('Warm paper', 'Tickets, reports, cards', 'tx-paper', '#F3EFE6')}${mat('Kit mesh', 'Club colour panels', 'tx-mesh big', '#1E6BFF')}${mat('Speed stripes', 'Defence, banners', 'speed', '#0B1428')}</div>`)}
${sec('Motifs', `<div class="motifs"><div class="bolt"><div class="cut-l tx-mesh" style="background-color:#1E6BFF"></div><div class="cut-r tx-mesh" style="background-color:#B3202A"></div><span>Lightning cut</span></div><div class="ticket"><div class="top tx-paper">Ticket edge</div><div class="perf"><i></i><i></i></div><div class="top tx-paper">Stub</div></div><div class="stamps tx-paper"><span class="stamp" style="color:#1F7A3A">Win</span><span class="stamp" style="color:#4a4e57">Draw</span><span class="stamp" style="color:#B3202A">Loss</span></div><div class="kk"><span class="kicker">Matchday 03</span>${trophy(56)}</div></div>`)}
${sec('Starknet League clubs', `<div class="crests">${ECOSYSTEMS.map(e => `<figure>${crest(e, 88)}<figcaption>${e.name}</figcaption></figure>`).join('')}</div>`)}
${sec('Shirts', `<div class="shirts">${ECOSYSTEMS.map(e => shirt(e)).join('')}</div>`)}
${sec('Pitch style and tactics', `<div class="tactics"><svg viewBox="0 0 100 64" class="full">${pitchFull()}</svg>${['LONG', 'DRIVE', 'WIDE', 'COVER', 'PRESS', 'DROP'].map(r => `<figure class="tx-paper">${diagram(r)}<figcaption>${readName(r)}</figcaption></figure>`).join('')}</div>`)}
${sec('Stadium art', `<div class="stad">${stadium('#1E6BFF', '#B3202A')}</div>`)}
`;
