import { commitHash, randomFelt, rollFor, turnMessage, verifyBot, type TurnRecord } from './proto';

/**
 * Plays one match against the bot over HTTP. Secrets rule: a read and its salt stay in this object until the
 * reveal request; the commit request carries only the hash. Nothing here touches the wallet.
 */
export class BotMatch {
  readonly turns: TurnRecord[] = [];
  botKey = 0n;
  constructor(private o: { botUrl: string; matchId: bigint; player: bigint; /** dev bot without a chain needs the formations in the open request */ devForms?: { formation: number; oppFormation: number } }) {}

  private async post(path: string, body: Record<string, unknown>): Promise<Record<string, string>> {
    let last: unknown;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const r = await fetch(this.o.botUrl + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
        const j = (await r.json().catch(() => ({}))) as Record<string, string>;
        if (r.ok) return j;
        if (r.status < 500) throw Object.assign(new Error(`${path}: ${r.status} ${j.error ?? ''}`), { fatal: true });
        last = new Error(`${path}: ${r.status}`);
      } catch (e) { if ((e as { fatal?: boolean }).fatal) throw e; last = e; }
      await new Promise(res => setTimeout(res, 400 * (attempt + 1)));
    }
    throw last instanceof Error ? last : new Error('bot unreachable');
  }

  async open(): Promise<void> {
    const j = await this.post('/match', { matchId: this.o.matchId.toString(), player: '0x' + this.o.player.toString(16), ...(this.o.devForms ?? {}) });
    this.botKey = BigInt(j.botKey);
  }

  /** One turn: commit (hash only) -> verify the bot's signature -> reveal -> the bot's read, plus the roll both sides derive. */
  async turn(read: number): Promise<{ awayRead: number; roll10: number; zoneBit: number }> {
    const turn = this.turns.length, id = this.o.matchId.toString(), salt = randomFelt();
    const hp = commitHash(read, salt, this.o.player, this.o.matchId, turn);
    const a = await this.post('/commit', { matchId: id, turn, hp: '0x' + hp.toString(16) });
    const hb = BigInt(a.hb), sigR = BigInt(a.sigR), sigS = BigInt(a.sigS);
    if (!verifyBot(turnMessage(this.o.matchId, turn, hp, hb), this.botKey, sigR, sigS)) throw new Error('bot signature does not verify');
    const b = await this.post('/reveal', { matchId: id, turn, read, salt: '0x' + salt.toString(16) });
    const awayRead = Number(b.read), awaySalt = BigInt(b.salt);
    if (commitHash(awayRead, awaySalt, this.botKey, this.o.matchId, turn) !== hb) throw new Error('bot reveal does not match its commit');
    const [roll10, zoneBit] = rollFor(salt, awaySalt, this.o.matchId, turn);
    this.turns.push({ homeRead: read, homeSalt: salt, awayRead, awaySalt, sigR, sigS });
    return { awayRead, roll10, zoneBit };
  }
}
