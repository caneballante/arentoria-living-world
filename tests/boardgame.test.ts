import { describe, expect, it } from "vitest";
import {
  answer,
  bakeBillGp,
  bankGpOf,
  BoardGameError,
  checkInvest,
  createGame,
  dcFor,
  gangTakeGp,
  historyOf,
  payday,
  playWeek,
  setGang,
  setInvest,
  setShowdown,
  standings,
  startWeek,
  teamPot,
  undoPayday,
  type BoardGameFile,
  type InvestOrder,
} from "../src/boardgame/model";
import { buildTableView } from "../src/boardgame/view";
import { restore } from "../src/engine/simulate";
import { boardGame as board } from "../src/world/boardgame";
import { START, world } from "./helpers";

const NOW = "2026-12-01T00:00:00Z";
const three = () =>
  createGame(world, board, {
    players: [
      { name: "Ash", color: "#c0392b", district: "commons" },
      { name: "Bee", color: "#2980b9", district: "high-march" },
      { name: "Cy", color: "#27ae60", district: "shades" },
    ],
    seed: "board-test",
    startDay: START,
    now: NOW,
  });
const bank = (g: BoardGameFile, i: number) => bankGpOf(restore(g.players[i]!.snapshot).business.cashCp);

/** The week's customers: pies sold plus everyone turned away. */
const demandOf = (g: BoardGameFile, i: number) => {
  const w = restore(g.players[i]!.snapshot).weeks.at(-1)!;
  const t = w.shortfall?.turnedAway;
  return w.sold + (t ? t.noBake + t.soldOut + t.allocation + t.shortHanded : 0);
};

interface RoundLog {
  /** Each bank once fights are settled (loot included), before Invest. */
  before: number[];
  /** Coins handed over during the week: at Invest, and to any gang. */
  paid: number[];
}

/**
 * Run the current week: fights are won, players in `gangs` lose a Street Roll, every card
 * is answered (troubles paid, offers take the first option), then payday.
 */
function playRound(g: BoardGameFile, orders: Record<number, Partial<InvestOrder>> = {}, log: RoundLog = { before: [], paid: [] }, gangs: number[] = []): BoardGameFile {
  g.players.forEach((p, i) => {
    if (p.board.out) return;
    if (p.board.showdown) g = setShowdown(world, board, g, p.id, "won", NOW);
    const cur = g.players[i]!.board;
    const order = { district: cur.district, tracks: { ...cur.tracks }, carts: cur.carts, ...orders[i] };
    if (!checkInvest(board, g.players[i]!, order).errors.length) g = setInvest(board, g, p.id, order, NOW);
  });
  g.players.forEach((_, i) => (log.before[i] = bank(g, i)));
  g.players.forEach((p, i) => (log.paid[i] = p.board.out ? 0 : checkInvest(board, p).costGp));
  g = startWeek(board, g, NOW);
  for (const i of gangs) {
    log.paid[i]! += gangTakeGp(board, g.players[i]!);
    g = setGang(board, g, g.players[i]!.id, true, NOW);
  }
  for (const p of g.players) {
    for (let i = 0; i < 20; i++) {
      const next = playWeek(world, board, g, g.players.find((x) => x.id === p.id)!).open[0];
      if (!next) break;
      g = answer(world, board, g, p.id, next.decisionId, next.kind === "offer" ? { kind: "offer", optionId: next.options![0]!.id } : { kind: "trouble", result: "paid" }, NOW);
    }
  }
  return payday(world, board, g, NOW);
}

describe("board game setup", () => {
  it("gives each player the starting bank less their district's entry fee", () => {
    const g = three();
    expect(g.players.map((p) => p.board.district)).toEqual(["commons", "high-march", "shades"]);
    expect(bank(g, 0)).toBe(board.startingBankGp - board.districts.commons!.entryGp);
    expect(bank(g, 1)).toBe(board.startingBankGp - board.districts["high-march"]!.entryGp);
    expect(bank(g, 2)).toBe(board.startingBankGp - board.districts.shades!.entryGp);
    expect(g.week).toBe(1);
    expect(g.phase).toBe("invest");
  });

  it("is deterministic for the same seed", () => {
    expect(JSON.stringify(three().players)).toBe(JSON.stringify(three().players));
  });
});

describe("investing", () => {
  it("charges coins for the week's Advertising and Protection, moves, carts and the bake up front", () => {
    const g = three();
    const p = g.players[0]!; // the Commons: no rent
    const plain = checkInvest(board, p);
    expect([plain.spendGp, plain.bakeGp, plain.costGp]).toEqual([0, bakeBillGp(board, 0, 0, 1), bakeBillGp(board, 0, 0, 1)]);
    // Quality and Production cost nothing to change: only the bake grows.
    const fancy = checkInvest(board, p, { district: "commons", tracks: { ...p.board.tracks, quality: 2, production: 1 }, carts: 1 });
    expect([fancy.spendGp, fancy.bakeGp]).toEqual([0, bakeBillGp(board, 2, 1, 1)]);
    const ads = checkInvest(board, p, { district: "commons", tracks: { ...p.board.tracks, advertising: 1, protection: 1 }, carts: 1 });
    expect(ads.spendGp).toBe(2 * board.levelCostGp.standard);
    const two = checkInvest(board, p, { district: "commons", tracks: p.board.tracks, carts: 2 });
    expect([two.spendGp, two.bakeGp]).toEqual([board.secondCartGp, bakeBillGp(board, 0, 0, 2)]);
    const move = checkInvest(board, p, { district: "scholarium", tracks: p.board.tracks, carts: 1 });
    expect(move.spendGp).toBe(board.moveFeeGp + board.districts.scholarium!.entryGp);
  });

  it("prices the bake grid in whole 10 gp coins, dearer for more and better pies", () => {
    for (const carts of [1, 2] as const)
      for (let q = 0; q <= board.maxLevel; q++)
        for (let pr = 0; pr <= board.maxLevel; pr++) {
          const gp = bakeBillGp(board, q, pr, carts);
          expect(gp % 10).toBe(0);
          if (q > 0) expect(gp).toBeGreaterThanOrEqual(bakeBillGp(board, q - 1, pr, carts));
          if (pr > 0) expect(gp).toBeGreaterThanOrEqual(bakeBillGp(board, q, pr - 1, carts));
        }
  });

  it("charges gold districts more per level, adds the pitch rent, and refuses orders over the bank", () => {
    const p = three().players[1]!; // High March: a gold district with pitch rent
    const one = checkInvest(board, p, { district: "high-march", tracks: { ...p.board.tracks, advertising: 1 }, carts: 1 });
    expect(one.spendGp).toBe(board.levelCostGp.gold + board.districts["high-march"]!.rentGp);
    const all = checkInvest(board, p, { district: "crown-ward", tracks: { protection: 3, advertising: 3, quality: 3, production: 3 }, carts: 2 });
    expect(all.errors.some((e) => e.includes("bank only holds"))).toBe(true);
  });

  it("sets DCs from the district and the matching track", () => {
    const rule = board.trouble.find((t) => t.track === "advertising")!;
    const none = dcFor(board, rule, "grand-market", { protection: 0, advertising: 0, quality: 0, production: 0 });
    const loud = dcFor(board, rule, "grand-market", { protection: 0, advertising: 2, quality: 0, production: 0 });
    expect(loud.dc).toBe(none.dc - 2 * board.dc.perLevel);
    expect(none.dc).toBeLessThanOrEqual(board.dc.max);
  });

  it("charges Advertising and Protection again every week they are kept", () => {
    let g = three();
    const order = { tracks: { protection: 1, advertising: 1, quality: 0, production: 0 } };
    const log: RoundLog = { before: [], paid: [] };
    g = playRound(g, { 0: order }, log);
    const first = log.paid[0]!;
    g = playRound(g, { 0: order }, log);
    expect(log.paid[0]).toBe(first);
    expect(checkInvest(board, g.players[0]!, { district: "commons", tracks: order.tracks, carts: 1 }).spendGp).toBe(2 * board.levelCostGp.standard);
    // Dropping them to nothing costs nothing (and refunds nothing).
    expect(checkInvest(board, g.players[0]!, { district: "commons", tracks: { ...order.tracks, protection: 0, advertising: 0 }, carts: 1 }).spendGp).toBe(0);
  }, 30_000);
});

describe("a full game", () => {
  it("plays 8 weeks; loot, coins paid at Invest and to gangs, and each card's Collect/Pay match the bank", () => {
    let g = three();
    for (let w = 1; w <= board.weeks; w++) {
      const invest: Record<number, Partial<InvestOrder>> = w === 1 ? { 0: { tracks: { protection: 0, advertising: 1, quality: 0, production: 1 } }, 1: { tracks: { protection: 0, advertising: 0, quality: 3, production: 0 } } } : {};
      const log: RoundLog = { before: [], paid: [] };
      // Gangs get past the Shades cart in weeks 2 and 3: a fight (won) in week 4.
      g = playRound(g, invest, log, w === 2 || w === 3 ? [2] : []);
      const { before, paid } = log;
      const round = g.rounds[g.rounds.length - 1]!;
      expect(round.week).toBe(w);
      for (const card of round.cards) {
        const i = g.players.findIndex((p) => p.id === card.playerId);
        const money = card.lines.find((l) => l.kind === "collect" || l.kind === "pay");
        if (!money || (money.kind !== "collect" && money.kind !== "pay")) throw new Error("card has no money line");
        expect(money.bankGp).toBe(bank(g, i));
        const spent = paid[i]!;
        expect(card.money.bakeGp).toBeGreaterThan(0);
        const loan = card.lines.some((l) => l.kind === "loan") ? board.loan.amountGp : 0;
        const delta = money.kind === "collect" ? money.amountGp : -money.amountGp;
        expect(card.money.paidGp).toBe(spent);
        if (!card.lines.some((l) => l.kind === "out")) {
          expect(before[i]! - spent + delta + loan).toBe(bank(g, i));
          expect(card.row.gp).toBe(bank(g, i) - loan - before[i]!);
        }
        expect(card.row.week).toBe(w);
        expect(card.lines.some((l) => l.kind === "history")).toBe(true);
        expect(card.story.every((s) => s.basis.length > 0)).toBe(true);
      }
      if (w === 3) expect(g.players[2]!.board.showdown).not.toBeNull();
      if (w === 4) expect(g.players[2]!.board.strikes.shades).toBe(0);
    }
    expect(historyOf(g, g.players[0]!.id).map((r) => r.week)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(historyOf(g, g.players[2]!.id).filter((r) => r.gang).map((r) => r.week)).toEqual([2, 3]);
    // The co-op pot: everyone's banks less loans, above the money they started with, split evenly.
    const pot = teamPot(board, g);
    expect(pot.profitGp).toBe(standings(board, g).reduce((a, s) => a + s.scoreGp, 0) - 3 * board.startingBankGp);
    expect(pot.shareGp).toBe(Math.floor(Math.max(0, pot.profitGp) / 3));
    // Crews, thefts and inspections are played at the table: the simulation's own never move.
    for (const p of g.players) {
      const st = restore(p.snapshot);
      expect(st.threads.extortion?.stage ?? 0).toBe(0);
      expect(st.threads.inspection?.stage ?? 0).toBe(0);
      // Only effects a player can act on reach the timeline.
      for (const c of p.board.timeline) expect(board.timeline.some(([k]) => c.sourceId.includes(k))).toBe(true);
    }
    expect(g.week).toBe(board.weeks + 1);
    expect(() => startWeek(board, g, NOW)).toThrow(BoardGameError);
    const st = standings(board, g);
    expect(st).toHaveLength(3);
    expect(buildTableView(world, board, g).phase).toBe("finished");
  }, 60_000);

  it("Advertising brings more customers for the week it is bought, with no lasting bill", () => {
    let quiet = three();
    let loud = three();
    loud = playRound(loud, { 0: { tracks: { protection: 0, advertising: 2, quality: 0, production: 3 } } });
    quiet = playRound(quiet, { 0: { tracks: { protection: 0, advertising: 0, quality: 0, production: 3 } } });
    expect(demandOf(loud, 0)).toBeGreaterThan(demandOf(quiet, 0) * 1.4);
    expect(restore(loud.players[0]!.snapshot).plan.advertisingCpPerWeek).toBe(0);
    // Next week without it, the crowd is back to about what it was.
    loud = playRound(loud, { 0: { tracks: { protection: 0, advertising: 0, quality: 0, production: 3 } } });
    quiet = playRound(quiet);
    expect(demandOf(loud, 0)).toBeLessThan(demandOf(quiet, 0) * 1.2);
  }, 30_000);

  it("undo puts the last payday back", () => {
    const g0 = three();
    const g1 = playRound(g0);
    const back = undoPayday(g1, NOW);
    expect(back.week).toBe(1);
    expect(back.phase).toBe("resolve");
    expect(back.players.map((p) => p.snapshot)).toEqual(g0.players.map((p) => p.snapshot));
  }, 30_000);
});

describe("the Street Roll", () => {
  it("is recorded only while the week runs", () => {
    const g = three();
    expect(() => setGang(board, g, g.players[2]!.id, true, NOW)).toThrow(BoardGameError);
  });

  it("a gang that gets through takes coins and leaves a Strike in the district", () => {
    let g = startWeek(board, three(), NOW);
    const cy = g.players[2]!;
    const before = buildTableView(world, board, g).players[2]!.bankGp;
    g = setGang(board, g, cy.id, true, NOW);
    const view = buildTableView(world, board, g).players[2]!;
    expect(view.gang).toEqual({ took: true, takeGp: board.gang.takeGp, range: 3 * board.districts.shades!.danger, protection: 0, fight: false });
    expect(view.bankGp).toBe(before - board.gang.takeGp);
    // Changed their mind: the coins come back.
    expect(buildTableView(world, board, setGang(board, g, cy.id, false, NOW)).players[2]!.bankGp).toBe(before);
    g = payday(world, board, g, NOW);
    expect(g.players[2]!.board.strikes.shades).toBe(1);
    expect(historyOf(g, cy.id)[0]!.gang).toBe(true);
    expect(g.rounds[0]!.cards.find((c) => c.playerId === cy.id)!.money.paidGp).toBe(checkInvest(board, three().players[2]!).costGp + board.gang.takeGp);
  }, 30_000);
});

describe("crew fights", () => {
  const withShowdown = (): BoardGameFile => {
    const g = three();
    const p = g.players[2]!;
    return { ...g, players: g.players.map((x) => (x.id === p.id ? { ...x, board: { ...x.board, strikes: { shades: 2 }, showdown: { district: "shades", crew: "The Crew" } } } : x)) };
  };

  it("blocks investing until the fight is recorded", () => {
    const g = withShowdown();
    expect(checkInvest(board, g.players[2]!).errors.some((e) => e.includes("fight"))).toBe(true);
  });

  it("winning clears the strikes and pays the gang's loot into the bank", () => {
    const g0 = withShowdown();
    const g = setShowdown(world, board, g0, g0.players[2]!.id, "won", NOW);
    const p = g.players[2]!;
    expect(p.board.showdown).toBeNull();
    expect(p.board.strikes.shades).toBe(0);
    expect(bank(g, 2)).toBe(bank(g0, 2) + board.gang.lootGp);
  });

  it("losing forces a move, with no move fee (only the entry fee)", () => {
    const g0 = withShowdown();
    const g = setShowdown(world, board, g0, g0.players[2]!.id, "lost", NOW);
    const p = g.players[2]!;
    expect(p.board.mustMove).toBe(true);
    expect(bank(g, 2)).toBe(bank(g0, 2));
    expect(checkInvest(board, p, { district: "shades", tracks: p.board.tracks, carts: 1 }).errors.some((e) => e.includes("must move"))).toBe(true);
    const away = checkInvest(board, p, { district: "outer-ward", tracks: p.board.tracks, carts: 1 });
    expect(away.errors).toEqual([]);
    expect(away.spendGp).toBe(board.districts["outer-ward"]!.entryGp);
  });
});
