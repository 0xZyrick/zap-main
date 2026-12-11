import './vercel-analytics';
import './hud/hud.css';
import { Hud } from './hud/hud';
import { Session } from './game/session';
import { CLUBS } from './opponent/opponent';

const params = new URLSearchParams(location.search);
const fast = params.has('fast');
let matchNo = 0;
let stop: (() => void) | null = null;
let session: Session;

const hud = new Hud(document.getElementById('root')!, {
  onStart: () => session.start(),
  onSecondHalf: () => session.continueSecondHalf(),
  onAgain: () => { matchNo++; newSession(); },
});

function newSession(): void {
  stop?.();
  session?.dispose();
  const seed = params.has('seed') ? Number(params.get('seed')) + matchNo : Math.floor(Math.random() * 1e9);
  session = new Session({ seed, club: CLUBS[matchNo % CLUBS.length], fast });
  stop = hud.bind(session);
}
newSession();
