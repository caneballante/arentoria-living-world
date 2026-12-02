/**
 * Plays many seeded 8-week board games with simple bot strategies, to see whether the
 * board game's numbers make sense: how much gold a week is worth, how often trouble and
 * offers come up, and how often a crew fight happens.
 *
 *   npm run board:balance -- --games 6
 */
import { answer, bakePies, bankGpOf, checkInvest, createGame, payday, playWeek, setInvest, setShowdown, standings, startWeek, type BoardGameFile, type InvestOrder, type PlayerRecord } from "../src/boardgame/model";
import { restore } from "../src/engine/simulate";
import { uniformFor } from "../src/engine/rng";
import { arentoria, DEFAULT_START_DAY } from "../src/world";
import { boardGame as board, type Track, type TrackLevels } from "../src/world/boardgame";

const args = process.argv.slice(2);
const games = Number(args[args.indexOf("--games") + 1]) || 6;
const NOW = "2026-12-01T00:00:00Z";

/**
 * Each bot bakes one quality of pie and matches Production to last week's sales (one
 * step up when it nearly sold out), then buys its upgrades as early as the bank allows,
 * keeping 40 gp back.
 */
type Strategy = { id: string; label: string; quality: number; adapt: boolean; upgrades: Track[] };
const strategies: Strategy[] = [
  { id: "idle", label: "300 Plain pies, no upgrades", quality: 0, adapt: false, upgrades: [] },
  { id: "plain", label: "Plain, bake to demand", quality: 0, adapt: true, upgrades: [] },
  { id: "plain-ads", label: "Plain to demand + Advertising", quality: 0, adapt: true, upgrades: ["advertising"] },
  { id: "good-ads", label: "Good to demand + Advertising", quality: 1, adapt: true, upgrades: ["advertising"] },
  { id: "fine-ads", label: "Fine to demand + Advertising", quality: 2, adapt: true, upgrades: ["advertising"] },
  { id: "exq-ads", label: "Exquisite to demand + Advertising", quality: 3, adapt: true, upgrades: ["advertising"] },
  { id: "safe", label: "Plain + Protection, then Advertising", quality: 0, adapt: true, upgrades: ["protection", "advertising"] },
];

function productionFor(s: Strategy, p: PlayerRecord): number {
  if (!s.adapt) return 0;
  const last = restore(p.snapshot).weeks.at(-1);
  if (!last) return 0;
  const levels = board.levels.production.map((_, i) => bakePies(board, i, p.board.carts));
  const current = levels.findIndex((n) => n >= last.produced) === -1 ? levels.length - 1 : levels.findIndex((n) => n >= last.produced);
  if (last.sold >= last.produced * 0.95) return Math.min(levels.length - 1, current + 1);
  const want = last.sold * 1.1;
  const i = levels.findIndex((n) => n >= want);
  return i === -1 ? levels.length - 1 : i;
}

function nextOrder(s: Strategy, p: PlayerRecord, district: string): InvestOrder {
  const t: TrackLevels = { ...p.board.tracks, quality: s.quality, production: productionFor(s, p) };
  const ok = (reserve: number) => {
    const c = checkInvest(board, p, { district, tracks: t, carts: p.board.carts });
    return !c.errors.length && c.bankAfterGp >= reserve;
  };
  // Can't afford the bake? Bake less, then plainer.
  while (!ok(0) && t.production > 0) t.production--;
  while (!ok(0) && t.quality > 0) t.quality--;
  for (const up of s.upgrades) {
    while (t[up] < board.maxLevel) {
      t[up] += 1;
      if (!ok(40)) {
        t[up] -= 1;
        break;
      }
    }
    if (t[up] < board.maxLevel) break;
  }
  return { district, tracks: t, carts: p.board.carts };
}

interface Tally {
  final: number[];
  weekly: number[];
  trouble: number;
  offers: number;
  strikes: number;
  fights: number;
  out: number;
  cards: number;
}

function play(district: string, s: Strategy, seed: string, t: Tally) {
  let g: BoardGameFile = createGame(arentoria, board, { players: [{ name: "Bot", color: "#000", district }], seed, startDay: DEFAULT_START_DAY, now: NOW });
  for (let w = 1; w <= board.weeks; w++) {
    let p = g.players[0]!;
    if (p.board.out) break;
    if (p.board.showdown) {
      const won = uniformFor(seed, "fight", w) < 0.5;
      t.fights++;
      g = setShowdown(g, p.id, won ? "won" : "lost", NOW);
      p = g.players[0]!;
    }
    let order = nextOrder(s, p, p.board.mustMove ? (district === "shades" ? "outer-ward" : "shades") : p.board.district);
    if (checkInvest(board, p, order).errors.length) order = { district: order.district, tracks: { ...p.board.tracks, quality: 0, production: 0 }, carts: p.board.carts };
    const bankBefore = bankGpOf(restore(p.snapshot).business.cashCp);
    g = setInvest(board, g, p.id, order, NOW);
    g = startWeek(board, g, NOW);
    for (let i = 0; i < 20; i++) {
      const wk = playWeek(arentoria, board, g, g.players[0]!);
      const next = wk.open[0];
      if (!next) break;
      if (next.kind === "offer") {
        t.offers++;
        g = answer(arentoria, board, g, p.id, next.decisionId, { kind: "offer", optionId: next.options![0]!.id }, NOW);
      } else {
        t.trouble++;
        const roll = Math.floor(uniformFor(seed, "roll", next.decisionId) * 20) + 1;
        const result = (next.dc ?? 10) >= 16 ? "paid" : roll === 20 ? "nat20" : roll >= (next.dc ?? 10) ? "passed" : "failed";
        g = answer(arentoria, board, g, p.id, next.decisionId, { kind: "trouble", result }, NOW);
      }
    }
    g = payday(arentoria, board, g, NOW);
    const card = g.rounds[g.rounds.length - 1]!.cards[0]!;
    const money = card.lines.find((l) => l.kind === "collect" || l.kind === "pay");
    if (money && (money.kind === "collect" || money.kind === "pay")) t.weekly.push(money.bankGp - bankBefore);
    t.cards += card.lines.filter((l) => l.kind === "place").length;
    t.strikes += card.lines.filter((l) => l.kind === "strike" && l.text.startsWith("Strike")).length;
  }
  const st = standings(board, g)[0]!;
  if (st.out) t.out++;
  t.final.push(st.scoreGp);
}

const pct = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))] ?? 0;
};

console.log(`\n=== Board game balance: ${games} games × ${board.weeks} weeks per district and strategy (provisional rules) ===`);
console.log(`Start ${board.startingBankGp} gp. Final = bank after week ${board.weeks}, less any loan.\n`);
console.log(`${"District".padEnd(14)}${"Strategy".padEnd(38)}${"Final p10/med/p90".padEnd(22)}${"Avg week".padEnd(10)}${"Trouble".padEnd(9)}${"Offers".padEnd(8)}${"Cards".padEnd(7)}${"Strikes".padEnd(9)}${"Fights".padEnd(8)}Out`);
const t0 = Date.now();
for (const district of Object.keys(board.districts)) {
  for (const s of strategies) {
    const t: Tally = { final: [], weekly: [], trouble: 0, offers: 0, strikes: 0, fights: 0, out: 0, cards: 0 };
    for (let i = 0; i < games; i++) play(district, s, `balance-${district}-${s.id}-${i}`, t);
    const avg = t.weekly.reduce((a, b) => a + b, 0) / Math.max(1, t.weekly.length);
    const per = (n: number) => (n / games).toFixed(1);
    console.log(
      `${district.padEnd(14)}${s.label.padEnd(38)}${`${pct(t.final, 0.1)} / ${pct(t.final, 0.5)} / ${pct(t.final, 0.9)}`.padEnd(22)}${`${avg.toFixed(0)} gp`.padEnd(10)}${per(t.trouble).padEnd(9)}${per(t.offers).padEnd(8)}${per(t.cards).padEnd(7)}${per(t.strikes).padEnd(9)}${per(t.fights).padEnd(8)}${t.out}`,
    );
  }
}
console.log(`\n(${((Date.now() - t0) / 1000).toFixed(1)}s) Trouble, offers, cards, strikes and fights are per game.`);
