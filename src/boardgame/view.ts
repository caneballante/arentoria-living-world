/**
 * What the DM's table page shows: plain data only, no engine state. The table page is
 * DM-only (it's the DM who reads the cards aloud), so it may carry report bases.
 */
import { restore } from "../engine/simulate";
import type { WorldDefinition } from "../engine/types";
import type { BoardConfig, TrackLevels } from "../world/boardgame";
import {
  bakeBillGp,
  bakePies,
  bankGpOf,
  minimumBakeGp,
  checkInvest,
  levelCostGp,
  playWeek,
  standings,
  weekDates,
  type Answer,
  type BoardGameFile,
  type InvestOrder,
  type Prompt,
  type RoundRecord,
  type Standing,
  type TimelineCard,
} from "./model";

export interface TableDistrict {
  id: string;
  name: string;
  crowd: number;
  wealth: number;
  danger: number;
  law: number;
  entryGp: number;
  rentGp: number;
  gold: boolean;
  levelCostGp: number;
  tagline: string;
}

export interface TablePlayer {
  id: string;
  name: string;
  color: string;
  out: boolean;
  district: string;
  districtName: string;
  tracks: TrackLevels;
  carts: 1 | 2;
  strikes: Record<string, number>;
  freeLevels: number;
  loanTaken: boolean;
  mustMove: boolean;
  stars: number;
  bankGp: number;
  showdown: { crew: string; districtName: string } | null;
  timeline: TimelineCard[];
  invest: { order: InvestOrder; costGp: number; bankAfterGp: number; items: { text: string; gp: number }[]; errors: string[] } | null;
  prompts: (Prompt & { answer: Answer | null })[];
  waiting: number;
}

export interface TableView {
  week: number;
  weeks: number;
  phase: "invest" | "resolve" | "finished";
  dates: { from: string; to: string } | null;
  seed: string;
  districts: TableDistrict[];
  rules: { maxLevel: number; moveFeeGp: number; secondCartGp: number; loan: { amountGp: number; repayGp: number }; startingBankGp: number; strikesForShowdown: number; minimumBakeGp: number };
  /** The bake grid (the laminated card): rows are Production levels, columns Quality levels. */
  bake: BakeGrid;
  players: TablePlayer[];
  lastRound: RoundRecord | null;
  roundsPlayed: number;
  standings: Standing[];
  canUndo: boolean;
}

export interface BakeGrid {
  qualityNames: string[];
  /** By cart count: one row per Production level. */
  carts: Record<1 | 2, { pies: number; prices: number[] }[]>;
}

export function bakeGrid(board: BoardConfig): BakeGrid {
  const rows = (carts: 1 | 2) =>
    board.levels.production.map((_, p) => ({ pies: bakePies(board, p, carts), prices: board.levels.quality.map((_, q) => bakeBillGp(board, q, p, carts)) }));
  return { qualityNames: board.levels.qualityNames, carts: { 1: rows(1), 2: rows(2) } };
}

export function tableDistricts(world: WorldDefinition, board: BoardConfig): TableDistrict[] {
  return Object.values(board.districts).map((d) => ({ ...d, name: world.neighborhoods[d.id]?.name ?? d.id, levelCostGp: levelCostGp(board, d.id) }));
}

export function buildTableView(world: WorldDefinition, board: BoardConfig, g: BoardGameFile): TableView {
  const finished = g.week > g.weeks;
  const name = (id: string) => world.neighborhoods[id]?.name ?? id;
  const players = g.players.map((p): TablePlayer => {
    const state = restore(p.snapshot);
    const week = !finished && g.phase === "resolve" && !p.board.out ? playWeek(world, board, g, p) : null;
    const check = !finished && g.phase === "invest" && !p.board.out ? checkInvest(board, p) : null;
    return {
      id: p.id,
      name: p.name,
      color: p.color,
      out: p.board.out,
      district: p.board.district,
      districtName: name(p.board.district),
      tracks: p.board.tracks,
      carts: p.board.carts,
      strikes: p.board.strikes,
      freeLevels: p.board.freeLevels,
      loanTaken: p.board.loanTaken,
      mustMove: p.board.mustMove,
      stars: p.board.stars,
      // While the week runs, the bank already shows what was paid at Invest.
      bankGp: p.board.out ? 0 : bankGpOf(state.business.cashCp) - (g.phase === "resolve" && !finished ? checkInvest(board, p).costGp : 0),
      showdown: p.board.showdown ? { crew: p.board.showdown.crew, districtName: name(p.board.showdown.district) } : null,
      timeline: p.board.timeline,
      invest: check ? { order: check.order, costGp: check.costGp, bankAfterGp: check.bankAfterGp, items: check.items.map((i) => ({ ...i, text: i.text.replace(/Move to ([a-z-]+)/, (_, id: string) => `Move to ${name(id)}`).replace(/Pitch rent in ([a-z-]+)/, (_, id: string) => `Pitch rent in ${name(id)}`) })), errors: check.errors } : null,
      prompts: week ? week.prompts.map((pr) => ({ ...pr, answer: p.draft.answers[pr.decisionId] ?? null })) : [],
      waiting: week ? week.open.length : 0,
    };
  });
  return {
    week: Math.min(g.week, g.weeks),
    weeks: g.weeks,
    phase: finished ? "finished" : g.phase,
    dates: finished ? null : weekDates(world, g, g.week),
    seed: g.seed,
    districts: tableDistricts(world, board),
    rules: { maxLevel: board.maxLevel, moveFeeGp: board.moveFeeGp, secondCartGp: board.secondCartGp, loan: board.loan, startingBankGp: board.startingBankGp, strikesForShowdown: board.strikesForShowdown, minimumBakeGp: minimumBakeGp(board) },
    bake: bakeGrid(board),
    players,
    lastRound: g.rounds[g.rounds.length - 1] ?? null,
    roundsPlayed: g.rounds.length,
    standings: standings(board, g),
    canUndo: !!g.previous,
  };
}
