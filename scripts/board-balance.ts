/**
 * Plays many seeded 8-week board games with simple bot strategies, to see whether the
 * board game's numbers make sense: what each district is worth, which weekly settings
 * pay, and how often gangs and fights come up. The bots also make the table's Street Rolls
 * (gang range, Protection dice), so the numbers include them.
 *
 *   npm run board:balance -- --games 4
 *   npm run board:balance -- --games 4 --all     (every strategy, not just each district's best)
 */
import { answer, bakePies, bankGpOf, checkInvest, createGame, gangRange, payday, playWeek, setGang, setInvest, setShowdown, standings, startWeek, type BoardGameFile, type PlayerRecord } from "../src/boardgame/model";
import { restore } from "../src/engine/simulate";
import { uniformFor } from "../src/engine/rng";
import { arentoria, DEFAULT_START_DAY } from "../src/world";
import { boardGame as board, type TrackLevels } from "../src/world/boardgame";

const args = process.argv.slice(2);
const games = Number(args[args.indexOf("--games") + 1]) || 4;
const showAll = args.includes("--all");
const NOW = "2026-12-01T00:00:00Z";

/** Each bot bakes one quality to last week's demand and buys the same Advertising and Protection every week. */
type Strategy = { id: string; quality: number; ads: number; protection: number };
const strategies: Strategy[] = [];
for (let quality = 0; quality <= 3; quality++)
  for (const ads of [0, 1, 2, 3])
    for (const protection of [0, 1, 2]) strategies.push({ id: `${board.levels.qualityNames[quality]} · Ads ${ads} · Prot ${protection}`, quality, ads, protection });

/** Bake to last week's demand (sold + turned away), with a little spare. */
function productionFor(p: PlayerRecord): number {
  const last = restore(p.snapshot).weeks.at(-1);
  if (!last) return 1;
  const t = last.shortfall?.turnedAway;
  const demand = last.sold + (t ? t.noBake + t.soldOut + t.allocation + t.shortHanded : 0);
  const levels = board.levels.production.map((_, i) => bakePies(board, i, p.board.carts));
  const i = levels.findIndex((n) => n >= demand * 1.05);
  return i === -1 ? levels.length - 1 : i;
}

function nextOrder(s: Strategy, p: PlayerRecord, district: string) {
  const t: TrackLevels = { quality: s.quality, production: productionFor(p), advertising: s.ads, protection: s.protection };
  const ok = () => !checkInvest(board, p, { district, tracks: t, carts: p.board.carts }).errors.length;
  // Can't afford it? Drop the extras first, then bake less, then plainer.
  while (!ok() && t.advertising > 0) t.advertising--;
  while (!ok() && t.protection > 0) t.protection--;
  while (!ok() && t.production > 0) t.production--;
  while (!ok() && t.quality > 0) t.quality--;
  return { district, tracks: t, carts: p.board.carts };
}

interface Tally {
  final: number[];
  gangs: number;
  hits: number;
  fights: number;
  out: number;
  offers: number;
}

function play(district: string, s: Strategy, seed: string, t: Tally) {
  let g: BoardGameFile = createGame(arentoria, board, { players: [{ name: "Bot", color: "#000", district }], seed, startDay: DEFAULT_START_DAY, now: NOW });
  for (let w = 1; w <= board.weeks; w++) {
    let p = g.players[0]!;
    if (p.board.out) break;
    if (p.board.showdown) {
      t.fights++;
      g = setShowdown(arentoria, board, g, p.id, uniformFor(seed, "fight", w) < 0.5 ? "won" : "lost", NOW);
      p = g.players[0]!;
    }
    // Chased out: the cheapest other district.
    const here = p.board.mustMove ? (p.board.district === "shades" ? "commons" : "shades") : p.board.district;
    g = setInvest(board, g, p.id, nextOrder(s, p, here), NOW);
    g = startWeek(board, g, NOW);
    p = g.players[0]!;
    // The Street Roll: a gang in range, then one d6 per Protection level.
    const order = p.draft.invest!;
    const roll = Math.floor(uniformFor(seed, "street", w) * 20) + 1;
    if (roll <= gangRange(board, order.district)) {
      t.gangs++;
      const blocked = Array.from({ length: order.tracks.protection }, (_, i) => Math.floor(uniformFor(seed, "block", w, i) * 6) + 1).some((d) => d >= board.gang.blockOn);
      if (!blocked) {
        t.hits++;
        g = setGang(board, g, p.id, true, NOW);
      }
    }
    for (let i = 0; i < 20; i++) {
      const next = playWeek(arentoria, board, g, g.players[0]!).open[0];
      if (!next) break;
      if (next.kind === "offer") t.offers++;
      g = answer(arentoria, board, g, p.id, next.decisionId, next.kind === "offer" ? { kind: "offer", optionId: next.options![0]!.id } : { kind: "trouble", result: "paid" }, NOW);
    }
    g = payday(arentoria, board, g, NOW);
  }
  const st = standings(board, g)[0]!;
  if (st.out) t.out++;
  t.final.push(st.scoreGp);
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;

console.log(`\n=== Board game balance: ${games} games × ${board.weeks} weeks per district and strategy (provisional rules) ===`);
console.log(`Start ${board.startingBankGp} gp. Final = bank after week ${board.weeks}, less any loan. Gangs, hits (unblocked) and fights are per game.\n`);
const t0 = Date.now();
for (const district of Object.keys(board.districts)) {
  const rows = strategies.map((s) => {
    const t: Tally = { final: [], gangs: 0, hits: 0, fights: 0, out: 0, offers: 0 };
    for (let i = 0; i < games; i++) play(district, s, `balance-${district}-${i}`, t);
    return { s, t, med: median(t.final) };
  });
  rows.sort((a, b) => b.med - a.med);
  const shown = showAll ? rows : [...rows.slice(0, 5), ...rows.filter((r) => r.s.ads === 0 && r.s.protection === 0 && r.s.quality === 0)];
  console.log(`${district}  (gang on 1–${gangRange(board, district)})`);
  for (const r of shown) {
    const per = (n: number) => (n / games).toFixed(1);
    console.log(`  ${r.s.id.padEnd(30)} median ${String(r.med).padStart(4)} gp   min ${String(Math.min(...r.t.final)).padStart(4)}   gangs ${per(r.t.gangs)}  hits ${per(r.t.hits)}  fights ${per(r.t.fights)}  out ${r.t.out}`);
  }
}
console.log(`\n(${((Date.now() - t0) / 1000).toFixed(1)}s)`);
