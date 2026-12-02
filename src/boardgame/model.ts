/**
 * The pie cart board game: three players, eight weeks, a simulated business each.
 *
 * Pure functions over a JSON-serializable BoardGameFile (storage lives in
 * src/persistence/board-files.ts). Like campaigns, every player's week is replayed
 * deterministically from the snapshot taken at the end of the previous week, so the DM
 * can change an answer and the week simply runs again.
 *
 * A week at the table:
 *   1. Invest   — the DM copies each player's card (bake, Advertising, Protection, district,
 *                 carts) into the app; the players pay for it in coins.
 *   2. Run      — every player's business is simulated for the week.
 *   3. Resolve  — Street Rolls at the table (the DM records any gang that took coins), and the
 *                 simulation's questions come back as pay-or-roll or choice cards.
 *   4. Payday   — each player gets a card listing exactly what to change on the table, and
 *                 the history row to write down.
 *
 * Board rules (costs, DCs, which decisions become cards) come from a BoardConfig, which
 * lives with the world content and is provisional.
 */
import { dateFromDay, formatDate } from "../engine/calendar";
import { fairPrice } from "../engine/economy";
import { applyIntervention, createInitialState, restore, runSimulation, snapshot, withCampaignCrew, type RunResult, type ScheduledIntervention } from "../engine/simulate";
import type { BusinessPlanInput } from "../engine/plan";
import type { Effect, EventRecord, PendingDecision, WorldDefinition, WorldState } from "../engine/types";
import { buildWeeklyReport } from "../narrative/weekly-report";
import { TRACKS, type BoardConfig, type BoardDistrict, type CardCategory, type DistrictStat, type Track, type TrackLevels, type TroubleRule } from "../world/boardgame";

export class BoardGameError extends Error {}

export type RollResult = "paid" | "passed" | "failed" | "nat20";
export type Answer = { kind: "trouble"; result: RollResult } | { kind: "offer"; optionId: string };

export interface InvestOrder {
  district: string;
  tracks: TrackLevels;
  carts: 1 | 2;
}

export interface TimelineCard {
  id: string;
  category: CardCategory;
  label: string;
  /** The timeline slot (week) the card sits in; null = the "until further notice" box. */
  week: number | null;
  faceUp: boolean;
  /** The condition, modifier or event the card stands for. */
  sourceId: string;
}

export interface Showdown {
  district: string;
  crew: string;
}

export interface PlayerBoard {
  district: string;
  tracks: TrackLevels;
  carts: 1 | 2;
  /** Strike tokens on the map, by district. */
  strikes: Record<string, number>;
  /** Free levels of Advertising or Protection won with a natural 20, used at the next Invest. */
  freeLevels: number;
  loanTaken: boolean;
  out: boolean;
  /** Lost a fight with a crew: must move at the next Invest. */
  mustMove: boolean;
  /** Two Strikes in one district: fought at the table right after the Street Roll; recorded at the next Invest. */
  showdown: Showdown | null;
  stars: number;
  timeline: TimelineCard[];
}

/** A question the DM read out, kept so an answered card still shows (and can be changed). */
export interface Prompt {
  decisionId: string;
  /** The simulation event that raised it (which board rule applies). */
  eventId: string;
  kind: "trouble" | "offer";
  category: CardCategory;
  title: string;
  /** What the players see happen. */
  text: string;
  prompt: string;
  /** Pay-or-roll cards. */
  dc?: number;
  dcBasis?: string;
  pay?: string;
  pass?: string;
  fail?: string;
  /** Choice cards. */
  options?: { id: string; label: string; description: string }[];
}

export interface PlayerRecord {
  id: string;
  name: string;
  color: string;
  board: PlayerBoard;
  /** Engine state at the start of the week being played. */
  snapshot: string;
  /** Answers and board effects for things that fall due after the last payday. */
  carry: { resolutions: Record<string, string>; interventions: ScheduledIntervention[] };
  /** gang: this week's Street Roll brought a gang that wasn't blocked (it took coins). */
  draft: { invest: InvestOrder | null; answers: Record<string, Answer>; prompts: Record<string, Prompt>; showdown: "won" | "lost" | null; gang?: boolean };
}

/** One row of a player's history: what they circled, and what came of it. */
export interface HistoryRow {
  week: number;
  district: string;
  pies: number;
  quality: string;
  advertising: number;
  protection: number;
  sold: number;
  wasted: number;
  turnedAway: number;
  /** The gang took coins this week. */
  gang: boolean;
  /** How the bank changed over the week (everything paid and collected; not the loan). */
  gp: number;
}

export type CardLine =
  | { kind: "collect"; amountGp: number; bankGp: number; text: string }
  | { kind: "pay"; amountGp: number; bankGp: number; text: string }
  | { kind: "flip"; text: string }
  | { kind: "place"; text: string }
  | { kind: "strike"; text: string }
  | { kind: "reputation"; text: string }
  | { kind: "loan"; text: string }
  | { kind: "initiative"; text: string }
  | { kind: "history"; text: string }
  | { kind: "out"; text: string };

export interface PaydayCard {
  playerId: string;
  name: string;
  color: string;
  week: number;
  district: string;
  /** What happened, from the simulation's weekly report (basis = why, for the DM). */
  story: { text: string; basis: string }[];
  /**
   * paidGp: coins handed over during the week (at Invest, and to a gang); costsGp: what the
   * simulated week really cost; bakeGp: the prepaid bake.
   */
  money: { takingsGp: number; costsGp: number; profitGp: number; bakeGp: number; bake: string; paidGp: number; oneOffs: { text: string; amountGp: number }[] };
  turnedAway: string | null;
  lines: CardLine[];
  stillActive: string[];
  /** Next week's festivals in the district: a reason to bake more. */
  comingUp: string[];
  /** The history row the player writes down. */
  row: HistoryRow;
}

export interface RoundRecord {
  week: number;
  cards: PaydayCard[];
}

export interface BoardGameFile {
  format: 1;
  kind: "board-game";
  seed: string;
  startDay: number;
  weeks: number;
  createdAt: string;
  updatedAt: string;
  /** The week being played (1-based); weeks + 1 once the game is over. */
  week: number;
  phase: "invest" | "resolve";
  players: PlayerRecord[];
  rounds: RoundRecord[];
  /** The file as it was before the last payday (one step of undo). */
  previous?: string;
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const GP = 100;
/** Physical coins come in 10 gp pieces: the bank is the cash rounded down to 10 gp. */
export const bankGpOf = (cashCp: number) => Math.floor(cashCp / (10 * GP)) * 10;
const gp = (cp: number) => Math.round(cp / GP);

export const ZERO_TRACKS: TrackLevels = { protection: 0, advertising: 0, quality: 0, production: 0 };
const TRACK_LABEL: Record<Track, string> = { protection: "Protection", advertising: "Advertising", quality: "Quality", production: "Production" };
const STAT_LABEL: Record<DistrictStat, string> = { crowd: "Crowd", wealth: "Wealth", danger: "Danger", law: "Law" };

export const weekStartDay = (g: Pick<BoardGameFile, "startDay">, week: number) => g.startDay + (week - 1) * 7;
export const weekEndDay = (g: Pick<BoardGameFile, "startDay">, week: number) => weekStartDay(g, week) + 6;
const weekOfDay = (g: Pick<BoardGameFile, "startDay">, day: number) => Math.floor((day - g.startDay) / 7) + 1;

const touch = (g: BoardGameFile, now: string): BoardGameFile => ({ ...g, updatedAt: now });

function districtOf(board: BoardConfig, id: string): BoardDistrict {
  const d = board.districts[id];
  if (!d) throw new BoardGameError(`"${id}" isn't a district on the board.`);
  return d;
}

export const levelCostGp = (board: BoardConfig, district: string) => (districtOf(board, district).gold ? board.levelCostGp.gold : board.levelCostGp.standard);

/** Bought for the week, per level. Quality and Production are the week's bake instead. */
export const UPGRADE_TRACKS = ["protection", "advertising"] as const satisfies readonly Track[];

/** The Street Roll that brings a gang to a district: a d20 at or under this (0: never). */
export const gangRange = (board: BoardConfig, district: string) => board.gang.rangePerDanger * districtOf(board, district).danger;

/** Pies baked a week for a Production level and cart count. */
export const bakePies = (board: BoardConfig, production: number, carts: 1 | 2) => board.levels.production[production]! + (carts === 2 ? board.secondCartProduction : 0);

/** The week's bake bill from the grid: pies × ingredient cost + overhead, rounded up to a 10 gp coin. */
export function bakeBillGp(board: BoardConfig, quality: number, production: number, carts: 1 | 2): number {
  const ingredients = (bakePies(board, production, carts) * board.bake.ingredientCp[quality]!) / GP;
  const overhead = carts === 2 ? board.bake.overheadGp.twoCarts : board.bake.overheadGp.oneCart;
  return Math.ceil((ingredients + overhead) / 10) * 10;
}

export const bakeLabel = (board: BoardConfig, o: Pick<InvestOrder, "tracks" | "carts">) =>
  `${bakePies(board, o.tracks.production, o.carts)} ${board.levels.qualityNames[o.tracks.quality]} pies`;

/** The cheapest bake a one-cart player can make: below this at payday, the Guild loan (then out). */
export const minimumBakeGp = (board: BoardConfig) => bakeBillGp(board, 0, 0, 1);

export function starsFor(board: BoardConfig, reputation: number): number {
  return 1 + board.starThresholds.filter((t) => reputation >= t).length;
}

/** The timeline card for a lasting effect, or null when it stays behind the scenes. */
export function timelineCategory(board: BoardConfig, id: string): CardCategory | null {
  const lower = id.toLowerCase();
  return board.timeline.find(([k]) => lower.includes(k))?.[1] ?? null;
}

/** The world the board game plays in: the same city, minus the choices the tracks already make. */
export function boardWorld(world: WorldDefinition, board: BoardConfig): WorldDefinition {
  return {
    ...world,
    events: world.events.filter((e) => !board.omittedEvents.includes(e.id)),
    stages: { ...world.stages, [board.stages.one.id]: board.stages.one, [board.stages.two.id]: board.stages.two },
  };
}

function wageOf(world: WorldDefinition, id: string): number {
  const s = world.staffPool.find((x) => x.id === id);
  if (!s) throw new BoardGameError(`Staff candidate "${id}" is missing from the world.`);
  return s.askingWageCpPerDay;
}

/** The business plan for a player's board: the tracks, district and carts, in simulation terms. */
export function planFor(world: WorldDefinition, board: BoardConfig, o: InvestOrder, startingCapitalCp: number, name: string): BusinessPlanInput {
  const n = world.neighborhoods[o.district];
  if (!n) throw new BoardGameError(`Unknown district "${o.district}".`);
  const L = board.levels;
  const quality = L.quality[o.tracks.quality]!;
  // Where street carts barely sell, the player's "cart" works delivery rounds instead.
  const outlet = districtOf(board, o.district).outlet;
  const role = outlet === "delivery" ? "runner" : "vendor";
  const sellers = outlet === "delivery" ? [board.staff.runner, board.staff.secondRunner] : [board.staff.vendor, board.staff.secondVendor];
  const staff: { candidateId: string; role: "vendor" | "runner"; wageCpPerDay: number }[] = sellers
    .slice(0, o.carts)
    .map((id) => ({ candidateId: id, role, wageCpPerDay: wageOf(world, id) }));
  // Protection is played at the table (gang rolls), so the simulated cart has none.
  return {
    ...structuredClone(board.basePlan),
    name,
    neighborhood: o.district,
    stage: o.carts === 2 ? board.stages.two.id : board.stages.one.id,
    quality,
    priceCp: Math.max(1, Math.round(fairPrice(world, n, quality))),
    weeklyProduction: L.production[o.tracks.production]! + (o.carts === 2 ? board.secondCartProduction : 0),
    constructWorkload: o.tracks.production >= L.pushedFrom ? "pushed" : "steady",
    channels: o.carts === 2 ? [{ type: outlet, share: 0.5 }, { type: outlet, share: 0.5 }] : [{ type: outlet, share: 1 }],
    staff,
    security: { precautions: false, protectionPaymentCpPerWeek: 0 },
    advertisingCpPerWeek: 0,
    startingCapitalCp,
  } as BusinessPlanInput;
}

/** The part of the plan the board controls (everything else stays as the simulation left it). */
function boardPatch(world: WorldDefinition, board: BoardConfig, o: InvestOrder) {
  const p = planFor(world, board, o, 0, "");
  return {
    neighborhood: p.neighborhood,
    stage: p.stage,
    quality: p.quality,
    priceCp: p.priceCp,
    weeklyProduction: p.weeklyProduction,
    constructWorkload: p.constructWorkload,
    channels: p.channels,
    staff: p.staff,
    security: p.security,
    advertisingCpPerWeek: p.advertisingCpPerWeek,
  };
}

/** Long enough to outlast any game. */
const WHOLE_GAME_DAYS = 1000;

/**
 * What the street already knows when a cart arrives (see BoardConfig.arrival). The threads
 * the table plays instead are frozen again on every arrival, so they never move.
 */
export function arrivalEffects(board: BoardConfig, district: string): Effect[] {
  const d = districtOf(board, district);
  const out: Effect[] = [...board.arrival.base];
  for (const stat of ["danger", "law", "crowd"] as const) for (let i = 0; i < d[stat]; i++) out.push(...(board.arrival.perPip[stat] ?? []));
  for (const threadId of board.frozenThreads) out.push({ kind: "thread", threadId, setProgress: 0, setStage: 0, freezeDays: WHOLE_GAME_DAYS });
  return out;
}

export function dcFor(board: BoardConfig, rule: TroubleRule, district: string, tracks: TrackLevels): { dc: number; basis: string } {
  const d = districtOf(board, district);
  const stat = d[rule.stat];
  const level = rule.track ? tracks[rule.track] : 0;
  const raw = board.dc.base + board.dc.perStat * stat - board.dc.perLevel * level;
  const dc = Math.max(board.dc.min, Math.min(board.dc.max, raw));
  const basis = `${board.dc.base} + ${board.dc.perStat}×${STAT_LABEL[rule.stat]} ${stat}${rule.track ? ` − ${board.dc.perLevel}×${TRACK_LABEL[rule.track]} ${level}` : " (no track helps)"}`;
  return { dc, basis };
}

function eventFor(state: WorldState, p: PendingDecision): EventRecord | undefined {
  return state.events.find((e) => e.id === p.eventRecordId);
}

type Surface = { kind: "trouble"; rule: TroubleRule } | { kind: "offer"; category: CardCategory } | { kind: "auto" };

function classify(board: BoardConfig, eventId: string | undefined): Surface {
  if (!eventId) return { kind: "auto" };
  const rule = board.trouble.find((t) => t.eventId === eventId);
  if (rule) return { kind: "trouble", rule };
  const offer = board.offers[eventId];
  if (offer) return { kind: "offer", category: offer };
  return { kind: "auto" };
}

/** How the simulation would answer on its own (standing orders, sandbox assumptions, default). */
function autoChoice(state: WorldState, p: PendingDecision): string {
  if (p.authority === "players" && p.standingOrder) {
    const v = (state.plan.standingOrders as Record<string, string>)[p.standingOrder];
    if (v && p.options.some((o) => o.id === v)) return v;
  }
  if (p.authority === "dm" && p.dmAssumption) {
    const v = (state.sandbox as unknown as Record<string, string>)[p.dmAssumption];
    if (v && p.options.some((o) => o.id === v)) return v;
  }
  return p.defaultOptionId;
}

function outcomeOf(rule: TroubleRule, result: RollResult) {
  return result === "paid" ? rule.pay : result === "failed" ? rule.fail : rule.pass;
}

function crewName(world: WorldDefinition, seed: string, district: string): string {
  const n = world.neighborhoods[district];
  if (!n) return "the local crew";
  const id = withCampaignCrew(n, seed).crewActorId;
  return world.actors.find((a) => a.id === id)?.name ?? "the local crew";
}

// ---------------------------------------------------------------------------
// Starting a game
// ---------------------------------------------------------------------------

export interface NewPlayer {
  name: string;
  color: string;
  district: string;
}

export function createGame(world: WorldDefinition, board: BoardConfig, o: { players: NewPlayer[]; seed: string; startDay: number; now: string }): BoardGameFile {
  if (o.players.length < 1 || o.players.length > 4) throw new BoardGameError("The board game takes one to four players.");
  const bw = boardWorld(world, board);
  const players = o.players.map((p, i): PlayerRecord => {
    const name = p.name.trim() || `Player ${i + 1}`;
    const d = districtOf(board, p.district);
    const capitalCp = (board.startingBankGp - d.entryGp) * GP;
    const order: InvestOrder = { district: p.district, tracks: { ...ZERO_TRACKS }, carts: 1 };
    const fresh = createInitialState(bw, planFor(bw, board, order, capitalCp, `${name}'s pies`), {
      seed: `${o.seed}:${i + 1}`,
      startDay: o.startDay,
      sandbox: { partyTopUps: "never", licensingOutcome: "approve" },
    });
    const state = applyIntervention(bw, fresh, { authority: "players", refId: "board-arrival-start", description: "Board game: arriving in the district", effects: arrivalEffects(board, p.district) }).state;
    return {
      id: `p${i + 1}`,
      name,
      color: p.color,
      board: { district: p.district, tracks: { ...ZERO_TRACKS }, carts: 1, strikes: {}, freeLevels: 0, loanTaken: false, out: false, mustMove: false, showdown: null, stars: starsFor(board, state.business.hidden.reputation), timeline: [] },
      snapshot: snapshot(state),
      carry: { resolutions: {}, interventions: [] },
      draft: { invest: null, answers: {}, prompts: {}, showdown: null, gang: false },
    };
  });
  return { format: 1, kind: "board-game", seed: o.seed, startDay: o.startDay, weeks: board.weeks, createdAt: o.now, updatedAt: o.now, week: 1, phase: "invest", players, rounds: [] };
}

// ---------------------------------------------------------------------------
// Invest
// ---------------------------------------------------------------------------

export interface InvestCheck {
  order: InvestOrder;
  /** Coins the player hands over at Invest: upgrades, moves and carts, plus the bake. */
  costGp: number;
  /** The bake bill (prepaid: the simulation charges the real costs during the week). */
  bakeGp: number;
  /** Upgrades, moves and carts: taken out of the business at the start of the week. */
  spendGp: number;
  bankGp: number;
  bankAfterGp: number;
  items: { text: string; gp: number }[];
  errors: string[];
}

/** Levels of Advertising and Protection bought for the week. */
const weeklyLevels = (o: Pick<InvestOrder, "tracks">) => UPGRADE_TRACKS.reduce((a, t) => a + Math.max(0, o.tracks[t]), 0);

/** Next week's order starts from this week's card (the DM changes only what the player changed). */
export function orderOf(p: PlayerRecord): InvestOrder {
  return p.draft.invest ?? { district: p.board.district, tracks: { ...p.board.tracks }, carts: p.board.carts };
}

/** What an Invest order costs and whether the player can do it. */
export function checkInvest(board: BoardConfig, p: PlayerRecord, order: InvestOrder = orderOf(p)): InvestCheck {
  const errors: string[] = [];
  const items: { text: string; gp: number }[] = [];
  const bankGp = bankGpOf(restore(p.snapshot).business.cashCp);
  if (!board.districts[order.district]) errors.push("Pick a district on the board.");
  const moving = order.district !== p.board.district;
  if (p.board.mustMove && !moving) errors.push("This cart was wrecked by the crew: it must move to another district.");
  if (moving && board.districts[order.district]) {
    // Chased out by a gang: no move fee, only the new district's entry fee.
    const fee = p.board.mustMove ? 0 : board.moveFeeGp;
    items.push({ text: `Move to ${order.district} (${fee ? `${fee} gp + ` : "chased out: no move fee, only "}entry fee)`, gp: fee + districtOf(board, order.district).entryGp });
  }
  if (order.carts === 2 && p.board.carts === 1) items.push({ text: "Second cart", gp: board.secondCartGp });
  let valid = true;
  for (const t of TRACKS) {
    const lvl = order.tracks[t];
    if (!Number.isInteger(lvl) || lvl < 0 || lvl > board.maxLevel) {
      errors.push(`${TRACK_LABEL[t]} must be between 0 and +${board.maxLevel}.`);
      valid = false;
    }
  }
  // Advertising and Protection are bought for this week only, per level.
  const levels = valid ? weeklyLevels(order) : 0;
  const free = Math.min(levels, p.board.freeLevels);
  if (levels > 0 && board.districts[order.district]) {
    const each = levelCostGp(board, order.district);
    const what = UPGRADE_TRACKS.filter((t) => order.tracks[t] > 0)
      .map((t) => `${TRACK_LABEL[t]} +${order.tracks[t]}`)
      .join(", ");
    const note = free > 0 ? ` (${free} level${free === 1 ? "" : "s"} free: natural 20)` : "";
    items.push({ text: `${what} this week at ${each} gp a level${note}`, gp: (levels - free) * each });
  }
  const rentGp = board.districts[order.district]?.rentGp ?? 0;
  if (rentGp > 0) items.push({ text: `Pitch rent in ${order.district} this week`, gp: rentGp });
  const spendGp = items.reduce((a, i) => a + i.gp, 0);
  const bakeGp = valid ? bakeBillGp(board, order.tracks.quality, order.tracks.production, order.carts) : 0;
  if (valid) items.push({ text: `This week's bake: ${bakeLabel(board, order)}`, gp: bakeGp });
  const costGp = spendGp + bakeGp;
  if (costGp > bankGp) errors.push(`That costs ${costGp} gp, but the bank only holds ${bankGp} gp. Bake fewer or plainer pies, or cut Advertising or Protection.`);
  if (p.board.showdown) errors.push("Record the fight with the crew first.");
  return { order, costGp, bakeGp, spendGp, bankGp, bankAfterGp: bankGp - costGp, items, errors };
}

export function setInvest(board: BoardConfig, g: BoardGameFile, playerId: string, order: InvestOrder, now: string): BoardGameFile {
  if (g.phase !== "invest") throw new BoardGameError("Investing happens before the week runs.");
  const players = g.players.map((p) => {
    if (p.id !== playerId) return p;
    if (p.board.out) throw new BoardGameError(`${p.name} is out of the game.`);
    const clean: InvestOrder = { district: order.district, carts: order.carts === 2 ? 2 : 1, tracks: Object.fromEntries(TRACKS.map((t) => [t, Math.round(order.tracks[t] ?? 0)])) as TrackLevels };
    return { ...p, draft: { ...p.draft, invest: clean } };
  });
  return touch({ ...g, players }, now);
}

/**
 * Record the fight two Strikes brought. Winning clears the Strikes and the players collect
 * the gang's loot from the bank at once; losing clears them too, but the cart must move.
 */
export function setShowdown(world: WorldDefinition, board: BoardConfig, g: BoardGameFile, playerId: string, result: "won" | "lost", now: string): BoardGameFile {
  if (g.phase !== "invest") throw new BoardGameError("Fights are settled before the week runs.");
  const bw = boardWorld(world, board);
  const players = g.players.map((p) => {
    if (p.id !== playerId) return p;
    if (!p.board.showdown) throw new BoardGameError(`${p.name} has no fight to settle.`);
    const next: PlayerBoard = { ...p.board, showdown: null, strikes: { ...p.board.strikes, [p.board.showdown.district]: 0 } };
    let snap = p.snapshot;
    if (result === "won") {
      const state = applyIntervention(bw, restore(p.snapshot), {
        authority: "players",
        refId: `board-loot-w${g.week}-${p.id}`,
        description: `Board game: the players beat ${p.board.showdown.crew} and took their loot`,
        effects: [{ kind: "account", action: "deposit", amountCp: board.gang.lootGp * GP, note: `Loot from ${p.board.showdown.crew} (board game)` }],
      }).state;
      snap = snapshot(state);
    } else next.mustMove = true;
    return { ...p, board: next, snapshot: snap, draft: { ...p.draft, showdown: result, invest: null } };
  });
  return touch({ ...g, players }, now);
}

/** What an unblocked gang takes this week: the full amount, or whatever is left after Invest. */
export function gangTakeGp(board: BoardConfig, p: PlayerRecord): number {
  return Math.max(0, Math.min(board.gang.takeGp, checkInvest(board, p).bankAfterGp));
}

/** The DM records the Street Roll: did a gang get past this player's Protection this week? */
export function setGang(board: BoardConfig, g: BoardGameFile, playerId: string, took: boolean, now: string): BoardGameFile {
  if (g.phase !== "resolve") throw new BoardGameError("Street Rolls happen once the week is running.");
  const players = g.players.map((p) => {
    if (p.id !== playerId) return p;
    if (p.board.out) throw new BoardGameError(`${p.name} is out of the game.`);
    if (took && gangRange(board, orderOf(p).district) === 0) throw new BoardGameError("No gang works this district.");
    return { ...p, draft: { ...p.draft, gang: took } };
  });
  return touch({ ...g, players }, now);
}

/** Board effects for the week: the Invest order, Advertising, crowding and any gang. */
function weekInterventions(world: WorldDefinition, board: BoardConfig, g: BoardGameFile, p: PlayerRecord, state: WorldState): ScheduledIntervention[] {
  const day = weekStartDay(g, g.week);
  const tag = `board-w${g.week}-${p.id}`;
  const out: ScheduledIntervention[] = [];
  const order = orderOf(p);
  const check = checkInvest(board, p, order);
  const effects: Effect[] = [];
  const current = { district: p.board.district, tracks: p.board.tracks, carts: p.board.carts };
  if (JSON.stringify(order) !== JSON.stringify(current) || p.draft.showdown) {
    effects.push({ kind: "plan", patch: boardPatch(world, board, order), note: "Board game: tracks, district and carts for the week" });
    if (order.district !== p.board.district) effects.push(...arrivalEffects(board, order.district));
  }
  // Only the week's Advertising and Protection, rent, moves and carts leave the business
  // here. The bake money stays in: the simulation spends it on the week's real costs, and
  // payday hands back what's left.
  if (check.spendGp > 0) {
    const bought = check.items.filter((i) => i.gp > 0 && !i.text.startsWith("This week's bake"));
    effects.push({ kind: "account", action: "withdraw", amountCp: check.spendGp * GP, note: `Board game: ${bought.map((i) => i.text).join(", ")}` });
  }
  if (effects.length) out.push({ day, authority: "players", refId: `${tag}-invest`, description: "Board game: the players invested", effects });
  const ads = board.levels.advertisingDemand[order.tracks.advertising] ?? 1;
  if (ads !== 1) {
    out.push({
      day,
      authority: "players",
      refId: `${tag}-ads`,
      description: `Board game: Advertising +${order.tracks.advertising} this week (criers and posters paid for at Invest)`,
      effects: [{ kind: "modifier", id: "board-ads", label: "Criers and posters this week", target: "demand", multiplier: ads, durationDays: 7 }],
    });
  }
  // The Street Roll at the table: an unblocked gang took coins.
  const takeGp = p.draft.gang ? gangTakeGp(board, p) : 0;
  if (takeGp > 0) {
    const crew = crewName(world, state.seed, order.district);
    out.push({
      day,
      authority: "players",
      refId: `${tag}-gang`,
      description: `Board game: ${crew} got past the cart's Protection`,
      effects: [{ kind: "account", action: "withdraw", amountCp: takeGp * GP, note: `Board game: handed ${takeGp} gp to ${crew}` }],
    });
  }
  const crowded = g.players.some((o) => o.id !== p.id && !o.board.out && orderOf(o).district === order.district);
  if (crowded) {
    out.push({
      day,
      authority: "players",
      refId: `${tag}-crowded`,
      description: "Board game: another player's cart trades in the same district",
      effects: [{ kind: "modifier", id: "board-crowded", label: "Another player's cart in the district", target: "demand", multiplier: board.crowdedDemandMultiplier, durationDays: 7 }],
    });
  }
  return out;
}

export function startWeek(board: BoardConfig, g: BoardGameFile, now: string): BoardGameFile {
  if (g.week > g.weeks) throw new BoardGameError("The game is over.");
  if (g.phase !== "invest") throw new BoardGameError("This week is already running.");
  for (const p of g.players) {
    if (p.board.out) continue;
    const c = checkInvest(board, p);
    if (c.errors.length) throw new BoardGameError(`${p.name}: ${c.errors.join(" ")}`);
  }
  return touch({ ...g, phase: "resolve" }, now);
}

export function backToInvest(g: BoardGameFile, now: string): BoardGameFile {
  if (g.phase !== "resolve") throw new BoardGameError("The week hasn't started.");
  return touch({ ...g, phase: "invest", players: g.players.map((p) => ({ ...p, draft: { ...p.draft, answers: {}, prompts: {}, gang: false } })) }, now);
}

// ---------------------------------------------------------------------------
// Running a player's week
// ---------------------------------------------------------------------------

export interface PlayerWeek {
  start: WorldState;
  result: RunResult;
  /** Cards still waiting for the table, newest last. */
  open: Prompt[];
  /** Every card raised this week (answered or not), in order. */
  prompts: Prompt[];
}

function promptFor(board: BoardConfig, p: PendingDecision, ev: EventRecord | undefined, district: string, tracks: TrackLevels): Prompt | null {
  const s = classify(board, ev?.eventId);
  if (s.kind === "auto") return null;
  const base = { decisionId: p.id, eventId: ev?.eventId ?? "", title: ev?.title ?? "Something needs an answer", text: ev?.playerText ?? "", prompt: p.prompt };
  if (s.kind === "offer") return { ...base, kind: "offer", category: s.category, options: p.options.filter((o) => o.id !== "flag").map((o) => ({ id: o.id, label: o.label, description: o.description })) };
  const { dc, basis } = dcFor(board, s.rule, district, tracks);
  const label = (id: string) => p.options.find((o) => o.id === id)?.label;
  return {
    ...base,
    kind: "trouble",
    category: s.rule.category,
    dc,
    dcBasis: basis,
    pay: `${label(s.rule.pay.option) ?? "Pay"}. ${s.rule.pay.text}`,
    pass: s.rule.pass.text,
    fail: s.rule.fail.text,
  };
}

/** Resolutions and board effects for the answers given so far this week. */
function answerInputs(board: BoardConfig, p: PlayerRecord, week: Pick<PlayerWeek, "start">, pendingById: Map<string, PendingDecision>, result?: RunResult) {
  const resolutions: Record<string, string> = {};
  const interventions: ScheduledIntervention[] = [];
  for (const [id, a] of Object.entries(p.draft.answers)) {
    if (a.kind === "offer") {
      resolutions[id] = a.optionId;
      continue;
    }
    const pending = pendingById.get(id);
    const ev = pending ? eventFor(result?.state ?? week.start, pending) ?? eventFor(week.start, pending) : undefined;
    const s = classify(board, ev?.eventId);
    if (!pending || s.kind !== "trouble") continue;
    const outcome = outcomeOf(s.rule, a.result);
    resolutions[id] = outcome.option;
    const extra = outcome.extra?.(pending, week.start) ?? [];
    if (extra.length) interventions.push({ day: pending.dueDay + 1, authority: "players", refId: `board-answer-${id}`, description: `Board game: ${s.rule.category} card — ${a.result === "paid" ? "paid" : a.result === "failed" ? "failed the roll" : "made the roll"}`, effects: extra });
  }
  return { resolutions, interventions };
}

/**
 * Simulate the player's week with the answers given so far. Questions the board doesn't
 * play (staff, licensing) are answered as the simulation would on its own.
 */
export function playWeek(world: WorldDefinition, board: BoardConfig, g: BoardGameFile, p: PlayerRecord): PlayerWeek {
  const bw = boardWorld(world, board);
  const start = restore(p.snapshot);
  const untilDay = weekEndDay(g, g.week);
  const auto: Record<string, string> = {};
  const seen = new Map<string, PendingDecision>();
  const base = [...p.carry.interventions, ...weekInterventions(bw, board, g, p, start)];
  const order = orderOf(p);
  // Run, learn which questions came up, and run again until nothing new needs applying:
  // questions the board doesn't play get the simulation's own answer, and answers given at
  // the table apply once the decision they belong to is known.
  let result: RunResult | undefined;
  let used = "";
  for (let i = 0; i < 60; i++) {
    const answers = answerInputs(board, p, { start }, seen, result);
    const key = `${Object.keys(answers.resolutions).sort().join(",")}|${Object.keys(auto).sort().join(",")}`;
    if (result && key === used) break;
    used = key;
    result = runSimulation(bw, start, {
      untilDay,
      pause: "decisions",
      resolutions: { ...p.carry.resolutions, ...auto, ...answers.resolutions },
      interventions: [...base, ...answers.interventions],
    });
    for (const d of result.pending) seen.set(d.id, d);
    for (const d of result.pending) {
      if (auto[d.id] || p.draft.answers[d.id] || !result.blocking.includes(d.id)) continue;
      if (classify(board, eventFor(result.state, d)?.eventId).kind === "auto") auto[d.id] = autoChoice(result.state, d);
    }
  }
  if (!result) throw new BoardGameError("The week could not be simulated.");
  const weekFrom = weekStartDay(g, g.week);
  const prompts: Prompt[] = [];
  const open: Prompt[] = [];
  const raised = result.state.events.filter((e) => e.decisionId && e.day >= weekFrom && e.day <= untilDay);
  for (const e of raised) {
    const id = e.decisionId!;
    const pending = result.state.pending.find((d) => d.id === id) ?? seen.get(id);
    const stored = p.draft.prompts[id];
    const prompt = pending ? promptFor(board, pending, e, order.district, order.tracks) : stored ?? null;
    if (!prompt) continue;
    prompts.push(prompt);
    if (!p.draft.answers[id]) open.push(prompt);
  }
  return { start, result, open, prompts };
}

export function answer(world: WorldDefinition, board: BoardConfig, g: BoardGameFile, playerId: string, decisionId: string, a: Answer, now: string): BoardGameFile {
  if (g.phase !== "resolve") throw new BoardGameError("Run the week first.");
  const p = g.players.find((x) => x.id === playerId);
  if (!p) throw new BoardGameError("No such player.");
  const week = playWeek(world, board, g, p);
  const prompt = week.prompts.find((x) => x.decisionId === decisionId);
  if (!prompt) throw new BoardGameError("That card is no longer in play.");
  if (a.kind !== prompt.kind) throw new BoardGameError("That answer doesn't fit this card.");
  if (a.kind === "offer" && !prompt.options?.some((o) => o.id === a.optionId)) throw new BoardGameError("That isn't one of the choices.");
  const players = g.players.map((x) =>
    x.id === playerId ? { ...x, draft: { ...x.draft, answers: { ...x.draft.answers, [decisionId]: a }, prompts: { ...x.draft.prompts, [decisionId]: prompt } } } : x,
  );
  return touch({ ...g, players }, now);
}

// ---------------------------------------------------------------------------
// Payday
// ---------------------------------------------------------------------------

/** Lasting effects a player can act on next week (see BoardConfig.timeline). */
function lastingEffects(board: BoardConfig, state: WorldState, weekEnd: number): { id: string; label: string; untilDay: number | null; category: CardCategory }[] {
  const out: { id: string; label: string; untilDay: number | null; category: CardCategory }[] = [];
  const add = (kind: string, id: string, label: string, untilDay: number | null) => {
    const category = timelineCategory(board, id);
    if (category && !out.some((x) => x.label === label)) out.push({ id: `${kind}:${id}`, label, untilDay, category });
  };
  for (const c of state.conditions) {
    if (!c.visibleToPlayers || c.id.startsWith("board-")) continue;
    if (c.untilDay !== undefined && c.untilDay <= weekEnd) continue;
    add("cond", c.id, c.label, c.untilDay ?? null);
  }
  for (const m of state.modifiers) {
    if (m.id.startsWith("board-") || m.untilDay <= weekEnd) continue;
    add("mod", m.id, m.label, m.untilDay);
  }
  return out;
}

/** Festivals in the district next week: a reason to bake more. */
function festivalsAhead(world: WorldDefinition, district: string, from: number, to: number): string[] {
  const out: string[] = [];
  for (let day = from; day <= to; day++) {
    const date = dateFromDay(world.calendar, day);
    for (const f of date.festivals) {
      const m = f.demandMultiplier[district] ?? f.demandMultiplier["*"] ?? 1;
      if (m <= 1.05 || out.some((x) => x.startsWith(f.name))) continue;
      out.push(`${f.name} (${date.weekdayName}): about ${Math.round((m - 1) * 100)}% more customers that day.`);
    }
  }
  return out;
}

const turnedAwayOf = (w: { shortfall?: { turnedAway: { noBake: number; soldOut: number; allocation: number; shortHanded: number } } } | undefined) => {
  const t = w?.shortfall?.turnedAway;
  return t ? t.noBake + t.soldOut + t.allocation + t.shortHanded : 0;
};

function turnedAwayLine(state: WorldState, weekStart: number): string | null {
  const w = state.weeks.find((x) => x.startDay === weekStart);
  const t = w?.shortfall?.turnedAway;
  if (!t) return null;
  const stock = t.soldOut + t.noBake;
  const hands = t.shortHanded + t.allocation;
  const total = stock + hands;
  if (total < 20) return null;
  const why = hands > stock ? "too few hands to serve them (a second cart would help)" : "the pies ran out (more Production would help)";
  return `About ${total} customers went home without a pie: ${why}.`;
}

function buildCard(world: WorldDefinition, board: BoardConfig, g: BoardGameFile, p: PlayerRecord, week: PlayerWeek, nextBoard: PlayerBoard, invest: InvestCheck, gangGp: number, loanGp: number, extraLines: CardLine[]): PaydayCard {
  const s1 = week.result.state;
  const from = weekStartDay(g, g.week);
  const to = weekEndDay(g, g.week);
  const record = s1.weeks.find((x) => x.startDay === from);
  const report = record ? buildWeeklyReport(boardWorld(world, board), s1, record) : null;
  // Board-game payments are withdrawals in the engine; the card shows them as coins instead.
  const story = (report?.lines ?? [])
    .filter((l, i) => i > 0 && l.brief && !l.basis.startsWith("DM-recorded withdrawal"))
    .map((l) => ({ text: l.text, basis: l.basis }));
  const oneOffs = s1.business.account.statement
    .filter((e) => e.kind === "one-off" && e.day >= from && e.day <= to)
    .map((e) => ({ text: e.description, amountGp: Math.round(e.amountCp / GP) }))
    .filter((e) => e.amountGp !== 0);
  // Coins on the table before payday (Invest and any gang already paid).
  const bankStart = bankGpOf(week.start.business.cashCp);
  const bankBefore = bankStart - invest.costGp - gangGp;
  const bankAfter = bankGpOf(s1.business.cashCp);
  const order = invest.order;
  const row: HistoryRow = {
    week: g.week,
    district: world.neighborhoods[order.district]?.name ?? order.district,
    pies: record?.produced ?? 0,
    quality: board.levels.qualityNames[order.tracks.quality] ?? "",
    advertising: order.tracks.advertising,
    protection: order.tracks.protection,
    sold: record?.sold ?? 0,
    wasted: record?.waste ?? 0,
    turnedAway: turnedAwayOf(record),
    gang: gangGp > 0,
    gp: bankAfter - loanGp - bankStart,
  };
  const delta = bankAfter - bankBefore;
  const loose = Math.max(0, Math.floor(s1.business.cashCp / GP) - bankAfter);
  const till = loose > 0 ? ` (${loose} gp more sits in the till until it makes a 10 gp coin.)` : "";
  const lines: CardLine[] = [];
  if (delta >= 0) lines.push({ kind: "collect", amountGp: delta, bankGp: bankAfter, text: `Collect ${delta} gp. Your bank should read ${bankAfter} gp.${till}` });
  else lines.push({ kind: "pay", amountGp: -delta, bankGp: bankAfter, text: `Pay ${-delta} gp to the bank. Your bank should read ${bankAfter} gp.${till}` });
  lines.push(...extraLines.filter((l) => l.kind === "loan" || l.kind === "out"));
  const n = (x: number) => (x === 0 ? "none" : String(x));
  lines.push({
    kind: "history",
    text: `Write down: ${row.pies} ${row.quality}, Advertising ${row.advertising ? `+${row.advertising}` : "none"}, Protection ${row.protection ? `+${row.protection}` : "none"}. Sold ${row.sold}, wasted ${n(row.wasted)}, turned away ${n(row.turnedAway)}. Week: ${row.gp >= 0 ? "+" : "−"}${Math.abs(row.gp)} gp.`,
  });
  // Lasting effects that ended: flip their cards.
  for (const c of p.board.timeline) if (c.faceUp && !nextBoard.timeline.find((x) => x.id === c.id)?.faceUp) lines.push({ kind: "flip", text: `Flip ${c.category} card “${c.label}”${c.week ? ` (week ${c.week})` : " (until further notice)"}: the effect is over.` });
  // New cards.
  for (const c of nextBoard.timeline) {
    if (p.board.timeline.some((x) => x.id === c.id)) continue;
    const where = c.week === null ? "the Until further notice box, face up" : c.faceUp ? `the week ${c.week} slot, face up` : `the week ${c.week} slot, face down`;
    lines.push({ kind: "place", text: `Place ${/^[aeiou]/i.test(c.category) ? "an" : "a"} ${c.category.toUpperCase()} card “${c.label}” in ${where}.` });
  }
  lines.push(...extraLines.filter((l) => l.kind === "strike" || l.kind === "initiative"));
  if (nextBoard.stars !== p.board.stars) lines.push({ kind: "reputation", text: `Reputation: move to ${"★".repeat(nextBoard.stars)}${"☆".repeat(5 - nextBoard.stars)}.` });
  return {
    playerId: p.id,
    name: p.name,
    color: p.color,
    week: g.week,
    district: world.neighborhoods[orderOf(p).district]?.name ?? orderOf(p).district,
    story,
    money: { takingsGp: gp(record?.revenueCp ?? 0), costsGp: gp(record?.costsCp ?? 0), profitGp: gp(record?.profitCp ?? 0), bakeGp: invest.bakeGp, bake: bakeLabel(board, invest.order), paidGp: invest.costGp + gangGp, oneOffs },
    turnedAway: turnedAwayLine(s1, from),
    lines,
    stillActive: nextBoard.timeline.filter((c) => c.faceUp).map((c) => `${c.label} (${c.week === null ? "until further notice" : `to week ${c.week}`})`),
    comingUp: g.week < g.weeks ? festivalsAhead(world, order.district, weekStartDay(g, g.week + 1), weekEndDay(g, g.week + 1)) : [],
    row,
  };
}

export function payday(world: WorldDefinition, board: BoardConfig, g: BoardGameFile, now: string): BoardGameFile {
  if (g.phase !== "resolve") throw new BoardGameError("Run the week first.");
  const bw = boardWorld(world, board);
  const weeks = new Map(g.players.filter((p) => !p.board.out).map((p) => [p.id, playWeek(world, board, g, p)]));
  for (const p of g.players) {
    const w = weeks.get(p.id);
    if (w && (w.open.length || w.result.status !== "completed")) throw new BoardGameError(`${p.name} still has cards to settle.`);
  }
  const from = weekStartDay(g, g.week);
  const to = weekEndDay(g, g.week);
  const cards: PaydayCard[] = [];
  const players = g.players.map((p): PlayerRecord => {
    const w = weeks.get(p.id);
    if (!w) return p;
    const order = orderOf(p);
    const invest = checkInvest(board, p, order);
    const gangGp = p.draft.gang ? gangTakeGp(board, p) : 0;
    let state = w.result.state;
    const extra: CardLine[] = [];
    const next: PlayerBoard = {
      ...p.board,
      district: order.district,
      tracks: { ...order.tracks },
      carts: order.carts,
      strikes: { ...p.board.strikes },
      freeLevels: Math.max(0, p.board.freeLevels - weeklyLevels(order)),
      mustMove: false,
      timeline: p.board.timeline.map((c) => ({ ...c })),
    };
    // Pay-or-roll results: natural 20s.
    for (const pr of w.prompts) {
      const a = p.draft.answers[pr.decisionId];
      if (a?.kind === "trouble" && a.result === "nat20") {
        next.freeLevels += 1;
        extra.push({ kind: "strike", text: `Natural 20! Next week, one level of Advertising or Protection is free.` });
      }
    }
    // The Street Roll: a gang that got past Protection leaves a Strike. The second one brings a fight,
    // played at the table straight after the Street Roll; its result is recorded at the next Invest.
    if (p.draft.gang) {
      const n = (next.strikes[order.district] ?? 0) + 1;
      const where = bw.neighborhoods[order.district]?.name ?? order.district;
      next.strikes[order.district] = n;
      const crew = crewName(bw, state.seed, order.district);
      extra.push({ kind: "strike", text: `Strikes in ${where}: ${n} of ${board.strikesForShowdown}.` });
      if (n >= board.strikesForShowdown) {
        if (g.week < g.weeks) {
          next.showdown = { district: order.district, crew };
          extra.push({ kind: "initiative", text: `The fight with ${crew}: if you won, take ${board.gang.lootGp} gp of their loot at the next Invest. If you lost, your cart must move then.` });
        } else extra.push({ kind: "initiative", text: `The fight with ${crew}: if you won, their ${board.gang.lootGp} gp of loot goes straight into the team's pot.` });
      }
    }
    // Timeline: only lasting effects a player can act on, face up in the slot where they end.
    const lasting = lastingEffects(board, state, to);
    for (const c of next.timeline) if (c.faceUp && !lasting.some((l) => l.id === c.sourceId)) c.faceUp = false;
    for (const l of lasting) {
      if (next.timeline.some((c) => c.sourceId === l.id && c.faceUp)) continue;
      const endWeek = l.untilDay === null ? null : weekOfDay(g, l.untilDay);
      next.timeline.push({ id: `${l.id}@w${g.week}`, category: l.category, label: l.label, week: endWeek !== null && endWeek <= g.weeks ? endWeek : null, faceUp: true, sourceId: l.id });
    }
    // Money trouble: a player who can't pay for next week's smallest bake (and the pitch rent) takes the guild
    // loan; if that still isn't enough, they're out. (After the last week, only debt counts.)
    let floorGp = g.week < g.weeks ? minimumBakeGp(board) + (board.districts[order.district]?.rentGp ?? 0) : 0;
    // A fight is coming: if it's lost, the cart must be able to move to the cheapest district.
    if (next.showdown && g.week < g.weeks) {
      const cheapest = Math.min(...Object.values(board.districts).filter((d) => d.id !== order.district).map((d) => d.entryGp + d.rentGp));
      floorGp = Math.max(floorGp, minimumBakeGp(board) + cheapest);
    }
    let loanGp = 0;
    if (bankGpOf(state.business.cashCp) < floorGp) {
      if (!next.loanTaken) {
        loanGp = board.loan.amountGp;
        state = applyIntervention(bw, state, { authority: "players", description: "Board game: the guild loan", refId: `board-loan-${p.id}`, effects: [{ kind: "account", action: "deposit", amountCp: board.loan.amountGp * GP, note: "Guild loan (board game)" }] }).state;
        next.loanTaken = true;
        extra.push({ kind: "loan", text: `Take the Guild loan: ${board.loan.amountGp} gp now, ${board.loan.repayGp} gp back at the end of the game.` });
      }
      if (bankGpOf(state.business.cashCp) < floorGp) {
        next.out = true;
        extra.push({ kind: "out", text: "Your cart is sold to pay the debts. You're out of the game: cheer on the others!" });
      }
    }
    next.stars = starsFor(board, state.business.hidden.reputation);
    const card = buildCard(bw, board, g, p, { ...w, result: { ...w.result, state } }, next, invest, gangGp, loanGp, extra);
    cards.push(card);
    // Carry forward only what still lies ahead.
    const open = new Set(state.pending.map((d) => d.id));
    const applied = new Set(state.appliedInterventions);
    const answered = answerInputs(board, p, w, new Map([...state.pending, ...w.result.state.pending].map((d) => [d.id, d])), w.result);
    const resolutions = Object.fromEntries(Object.entries({ ...p.carry.resolutions, ...answered.resolutions }).filter(([id]) => open.has(id)));
    const interventions = [...p.carry.interventions, ...answered.interventions].filter((iv) => iv.day > to && !applied.has(iv.refId ?? ""));
    return { ...p, board: next, snapshot: snapshot(state), carry: { resolutions, interventions }, draft: { invest: null, answers: {}, prompts: {}, showdown: null, gang: false } };
  });
  const { previous: _drop, ...before } = g;
  return touch({ ...g, previous: JSON.stringify(before), players, rounds: [...g.rounds, { week: g.week, cards }], week: g.week + 1, phase: "invest" }, now);
}

export function undoPayday(g: BoardGameFile, now: string): BoardGameFile {
  if (!g.previous) throw new BoardGameError("There's no payday to undo.");
  const prev = JSON.parse(g.previous) as BoardGameFile;
  return touch(prev, now);
}

// ---------------------------------------------------------------------------
// Standings
// ---------------------------------------------------------------------------

export interface Standing {
  playerId: string;
  name: string;
  color: string;
  bankGp: number;
  loanGp: number;
  scoreGp: number;
  stars: number;
  out: boolean;
}

export function standings(board: BoardConfig, g: BoardGameFile): Standing[] {
  return g.players
    .map((p) => {
      const bankGp = p.board.out ? 0 : bankGpOf(restore(p.snapshot).business.cashCp);
      const loanGp = p.board.loanTaken ? board.loan.repayGp : 0;
      return { playerId: p.id, name: p.name, color: p.color, bankGp, loanGp, scoreGp: p.board.out ? 0 : bankGp - loanGp, stars: p.board.stars, out: p.board.out };
    })
    .sort((a, b) => Number(a.out) - Number(b.out) || b.scoreGp - a.scoreGp || b.stars - a.stars);
}

/**
 * The co-op pot: the players share what the team made above everyone's starting money
 * (banks less loans; a player who went out lost their stake). Renown is added by hand.
 */
export function teamPot(board: BoardConfig, g: BoardGameFile): { profitGp: number; shareGp: number; players: number } {
  const banked = standings(board, g).reduce((a, s) => a + s.scoreGp, 0);
  const profitGp = banked - board.startingBankGp * g.players.length;
  return { profitGp, shareGp: Math.floor(Math.max(0, profitGp) / g.players.length), players: g.players.length };
}

/** Every payday row a player has written down so far. */
export function historyOf(g: BoardGameFile, playerId: string): HistoryRow[] {
  return g.rounds.flatMap((r) => r.cards.filter((c) => c.playerId === playerId && c.row).map((c) => c.row));
}

export function weekDates(world: WorldDefinition, g: BoardGameFile, week: number) {
  const fmt = (d: number) => formatDate(dateFromDay(world.calendar, d), world.calendar);
  return { from: fmt(weekStartDay(g, week)), to: fmt(weekEndDay(g, week)) };
}
