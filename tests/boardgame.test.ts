import { describe, expect, it } from "vitest";
import {
  answer,
  bakeBillGp,
  bankGpOf,
  BoardGameError,
  checkInvest,
  createGame,
  dcFor,
  payday,
  playWeek,
  setInvest,
  setShowdown,
  standings,
  startWeek,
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

/**
 * Run the current week, answering every card (troubles are paid, offers take the first
 * option), then payday. `paid` gets the coins each player handed over at Invest.
 */
function playRound(g: BoardGameFile, orders: Record<number, Partial<InvestOrder>> = {}, paid: number[] = []): BoardGameFile {
  g.players.forEach((p, i) => {
    if (p.board.out) return;
    if (p.board.showdown) g = setShowdown(g, p.id, "won", NOW);
    const cur = g.players[i]!.board;
    const order = { district: cur.district, tracks: { ...cur.tracks }, carts: cur.carts, ...orders[i] };
    if (!checkInvest(board, g.players[i]!, order).errors.length) g = setInvest(board, g, p.id, order, NOW);
  });
  g.players.forEach((p, i) => (paid[i] = p.board.out ? 0 : checkInvest(board, p).costGp));
  g = startWeek(board, g, NOW);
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
  it("charges coins for upgrades, moves and carts, and the week's bake up front", () => {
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

  it("charges gold districts more per +1, adds the pitch rent, and refuses orders over the bank", () => {
    const p = three().players[1]!; // High March: a gold district with pitch rent
    const one = checkInvest(board, p, { district: "high-march", tracks: { ...p.board.tracks, advertising: 1 }, carts: 1 });
    expect(one.spendGp).toBe(board.levelCostGp.gold + board.districts["high-march"]!.rentGp);
    const all = checkInvest(board, p, { district: "crown-ward", tracks: { protection: 3, advertising: 3, quality: 3, production: 3 }, carts: 2 });
    expect(all.errors.some((e) => e.includes("bank only holds"))).toBe(true);
  });

  it("sets DCs from the district and the matching track", () => {
    const rule = board.trouble.find((t) => t.track === "protection")!;
    const none = dcFor(board, rule, "shades", { protection: 0, advertising: 0, quality: 0, production: 0 });
    const guarded = dcFor(board, rule, "shades", { protection: 2, advertising: 0, quality: 0, production: 0 });
    expect(guarded.dc).toBe(none.dc - 2 * board.dc.perLevel);
    expect(none.dc).toBeLessThanOrEqual(board.dc.max);
  });
});

describe("a full game", () => {
  it("plays 8 weeks; coins paid at Invest plus each card's Collect/Pay match the bank", () => {
    let g = three();
    for (let w = 1; w <= board.weeks; w++) {
      const before = g.players.map((_, i) => bank(g, i));
      const invest: Record<number, Partial<InvestOrder>> = w === 1 ? { 0: { tracks: { protection: 0, advertising: 1, quality: 0, production: 1 } }, 1: { tracks: { protection: 0, advertising: 0, quality: 3, production: 0 } } } : {};
      const paid: number[] = [];
      g = playRound(g, invest, paid);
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
        if (!card.lines.some((l) => l.kind === "out")) expect(before[i]! - spent + delta + loan).toBe(bank(g, i));
        expect(card.story.every((s) => s.basis.length > 0)).toBe(true);
      }
    }
    expect(g.week).toBe(board.weeks + 1);
    expect(() => startWeek(board, g, NOW)).toThrow(BoardGameError);
    const st = standings(board, g);
    expect(st).toHaveLength(3);
    expect(buildTableView(world, board, g).phase).toBe("finished");
  }, 60_000);

  it("Advertising pushes visibility up every week without a weekly bill", () => {
    const vis = (g: BoardGameFile) => restore(g.players[0]!.snapshot).business.hidden.visibility;
    let quiet = three();
    let loud = three();
    loud = playRound(loud, { 0: { tracks: { protection: 0, advertising: 2, quality: 0, production: 0 } } });
    quiet = playRound(quiet);
    expect(vis(loud) - vis(quiet)).toBeGreaterThanOrEqual(board.levels.advertisingVisibility[2]! * 0.8);
    expect(restore(loud.players[0]!.snapshot).plan.advertisingCpPerWeek).toBe(0);
    loud = playRound(loud);
    quiet = playRound(quiet);
    expect(vis(loud) - vis(quiet)).toBeGreaterThan(board.levels.advertisingVisibility[2]!);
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

  it("winning clears the strikes and grants +1 Advertising", () => {
    const g = setShowdown(withShowdown(), withShowdown().players[2]!.id, "won", NOW);
    const p = g.players[2]!;
    expect(p.board.showdown).toBeNull();
    expect(p.board.strikes.shades).toBe(0);
    expect(p.board.tracks.advertising).toBe(1);
  });

  it("losing forces a move", () => {
    const g = setShowdown(withShowdown(), withShowdown().players[2]!.id, "lost", NOW);
    const p = g.players[2]!;
    expect(p.board.mustMove).toBe(true);
    expect(checkInvest(board, p, { district: "shades", tracks: p.board.tracks, carts: 1 }).errors.some((e) => e.includes("must move"))).toBe(true);
    expect(checkInvest(board, p, { district: "outer-ward", tracks: p.board.tracks, carts: 1 }).errors).toEqual([]);
  });
});
