/**
 * PROVISIONAL rules for the pie cart board game (Jon's design, 1 Dec 2026): three players,
 * eight weeks, a district map. Each week players circle four things on their card and pay
 * for them up front in 10 gp coins: how many pies, how good (the bake grid), and this
 * week's Advertising and Protection. At payday they collect their takings. The players
 * share the game's profit at the end (a co-op game).
 *
 * Gangs are played at the table, not simulated: every week each player makes a Street Roll,
 * and a roll inside their district's gang range brings a gang that Protection dice can
 * block. The DM records unblocked gangs here (the coins handed over), and the board tracks
 * Strikes and fights. The simulation's own crews, thefts and inspections are switched off.
 *
 * The board game is a layer over the simulation. Tracks become a business plan, every
 * week is a real simulated week, and the simulation's own decisions become pay-or-roll
 * or choice cards. These numbers are first guesses to be tuned after the first playtest;
 * nothing here is canon.
 */
import type { BusinessPlanInput } from "../engine/plan";
import { provisional, type Provenance } from "../engine/provenance";
import type { BusinessStage, Effect, PendingDecision, WorldState } from "../engine/types";
import { assumptions } from "./assumptions";

export const TRACKS = ["protection", "advertising", "quality", "production"] as const;
export type Track = (typeof TRACKS)[number];
export type TrackLevels = Record<Track, number>;

export type DistrictStat = "crowd" | "wealth" | "danger" | "law";

/** What the map shows for a district: 0–3 pips, the entry fee, and whether it's a gold district. */
export interface BoardDistrict {
  id: string;
  crowd: number;
  wealth: number;
  danger: number;
  law: number;
  entryGp: number;
  /** Pitch rent paid every week at Invest (the posh districts only). */
  rentGp: number;
  /** Gold districts charge more for each level of Advertising or Protection. */
  gold: boolean;
  /** How the player's "cart" trades here: a street cart, or delivery rounds where carts barely sell. */
  outlet: "cart" | "delivery";
  tagline: string;
}

export type TroubleKind = "crew" | "watch" | "guild" | "rival";
export type CardCategory = "Crew" | "City Watch" | "Guild" | "Rival" | "Supplier" | "Chefs" | "Staff" | "Opportunity";

/** One way a pay-or-roll card can end: a simulation option, plus any extra effects of the board result. */
export interface TroubleOutcome {
  option: string;
  /** Extra effects of the board result (applied the day after the decision takes effect). */
  extra?: (p: PendingDecision, state: WorldState) => Effect[];
  /** What the DM reads out. */
  text: string;
}

/** A simulation decision that the board plays as "pay, or roll a d20". */
export interface TroubleRule {
  /** The event that raised the decision (exact id, e.g. "extortion:stage-2"). */
  eventId: string;
  kind: TroubleKind;
  category: CardCategory;
  /** The district stat that sets the DC, and the track that lowers it (null: no track helps). */
  stat: DistrictStat;
  track: Track | null;
  pay: TroubleOutcome;
  pass: TroubleOutcome;
  fail: TroubleOutcome;
}

export interface BoardConfig {
  provenance: Provenance;
  weeks: number;
  startingBankGp: number;
  maxLevel: number;
  /** Advertising and Protection cost this much per level, every week. */
  levelCostGp: { standard: number; gold: number };
  moveFeeGp: number;
  secondCartGp: number;
  loan: { amountGp: number; repayGp: number };
  /** Demand multiplier on every cart in a district another player also trades in. */
  crowdedDemandMultiplier: number;
  strikesForShowdown: number;
  /**
   * Gangs at the table. A Street Roll (d20) at or under rangePerDanger × the district's
   * Danger brings a gang; each Protection level rolls a d6 that blocks on blockOn or more.
   * An unblocked gang takes takeGp (or whatever is left) and leaves a Strike; winning the
   * fight that two Strikes bring pays lootGp from the bank.
   */
  gang: { rangePerDanger: number; blockOn: number; takeGp: number; lootGp: number };
  /** DC = base + perStat × district stat − perLevel × track level, kept within [min, max]. */
  dc: { base: number; perStat: number; perLevel: number; min: number; max: number };
  districts: Record<string, BoardDistrict>;
  /** What each track level (0–3) means in the business plan. */
  levels: {
    /** Simulation quality tier for each Quality level. */
    quality: number[];
    /** What the players call each Quality level. */
    qualityNames: string[];
    /** Pies a week for each Production level (one cart). */
    production: number[];
    /** At this Production level the chefs are pushed past steady work. */
    pushedFrom: number;
    /**
     * Advertising is bought for the week: criers and posters bring this many times the
     * customers that week only (the simulation's own ad curve is too gentle to show in a
     * week). Protection is played at the table (see gang) and changes nothing here.
     */
    advertisingDemand: number[];
  };
  /** A second cart bakes this much more at every Production level. */
  secondCartProduction: number;
  /**
   * The bake grid: Quality and Production are this week's bake, paid for up front at
   * Invest (no upgrade coins). Price = pies × ingredient cost per pie + overhead, rounded
   * up to a 10 gp coin. The overhead folds in rent, wages, fuel, permits and upkeep. The
   * simulation charges the real costs during the week, and payday hands back whatever
   * the bake money didn't need, so the grid only has to be close.
   */
  bake: { ingredientCp: number[]; overheadGp: { oneCart: number; twoCarts: number } };
  staff: { vendor: string; secondVendor: string; runner: string; secondRunner: string };
  /**
   * What the street already knows when a cart arrives in a district (at the start and
   * after every move), so an eight-week game meets its district's trouble: effects for
   * each pip of the district's stat, plus a few for everyone.
   */
  arrival: { base: Effect[]; perPip: Partial<Record<"danger" | "law" | "crowd", Effect[]>> };
  stages: { one: BusinessStage; two: BusinessStage };
  /** The rest of the plan, the same for every player. */
  basePlan: Omit<BusinessPlanInput, "neighborhood" | "stage" | "quality" | "priceCp" | "weeklyProduction" | "constructWorkload" | "channels" | "staff" | "security" | "advertisingCpPerWeek" | "startingCapitalCp">;
  /** Events left out of the board game: the tracks already make these choices, or the table plays them. */
  omittedEvents: string[];
  /** Threads the table plays instead (frozen for the whole game). */
  frozenThreads: string[];
  trouble: TroubleRule[];
  /** Simulation decisions read out as a choice ("accept or decline"), by event id. */
  offers: Record<string, CardCategory>;
  /**
   * The lasting effects worth a card on the timeline: only ones that should change what a
   * player circles next week (by the first keyword the effect's id contains). Everything
   * else stays behind the scenes.
   */
  timeline: [string, CardCategory][];
  /** Reputation (0–100) at or above each threshold earns one more star (1 star minimum). */
  starThresholds: number[];
}

const P = provisional("Board game rules, 1 Dec 2026: first guesses to tune after the first playtest.");

// The map's pips follow each district's simulated numbers (customers, fair price, crime,
// enforcement), rounded to 0–3 so players can read them across the table.
const districts: BoardDistrict[] = [
  { id: "crown-ward", crowd: 1, wealth: 3, danger: 1, law: 3, entryGp: 80, rentGp: 10, gold: true, outlet: "delivery", tagline: "Officials and great houses. Trade by delivery round: rich orders, strict rules." },
  { id: "high-march", crowd: 1, wealth: 3, danger: 1, law: 2, entryGp: 60, rentGp: 40, gold: true, outlet: "delivery", tagline: "Few street buyers: trade by delivery round. They pay well for quality." },
  { id: "grand-market", crowd: 3, wealth: 2, danger: 2, law: 3, entryGp: 40, rentGp: 0, gold: false, outlet: "cart", tagline: "The biggest crowds in the city. The Guild and the Watch are everywhere." },
  { id: "scholarium", crowd: 2, wealth: 1, danger: 1, law: 2, entryGp: 30, rentGp: 0, gold: false, outlet: "cart", tagline: "Students count every copper but come back daily." },
  { id: "commons", crowd: 2, wealth: 1, danger: 2, law: 1, entryGp: 20, rentGp: 0, gold: false, outlet: "cart", tagline: "Crowded and hungry. Tight purses, lots of cheap rivals." },
  { id: "stoneback", crowd: 2, wealth: 1, danger: 2, law: 1, entryGp: 20, rentGp: 0, gold: false, outlet: "cart", tagline: "Workshop crews buy at the yard gates. Few rivals." },
  { id: "outer-ward", crowd: 2, wealth: 1, danger: 3, law: 1, entryGp: 20, rentGp: 0, gold: false, outlet: "cart", tagline: "Homes and lodgings. A familiar seller does steady trade." },
  { id: "shades", crowd: 2, wealth: 1, danger: 3, law: 0, entryGp: 10, rentGp: 0, gold: false, outlet: "cart", tagline: "Many people, little money. Regulars stay loyal; crews everywhere." },
];

const QUALITY_TIERS = [2, 3, 4, 5];

export const boardGame: BoardConfig = {
  provenance: P,
  weeks: 8,
  startingBankGp: 200,
  maxLevel: 3,
  levelCostGp: { standard: 10, gold: 20 },
  moveFeeGp: 20,
  secondCartGp: 60,
  loan: { amountGp: 50, repayGp: 70 },
  crowdedDemandMultiplier: 0.8,
  strikesForShowdown: 2,
  gang: { rangePerDanger: 3, blockOn: 4, takeGp: 30, lootGp: 50 },
  dc: { base: 10, perStat: 2, perLevel: 2, min: 2, max: 20 },
  districts: Object.fromEntries(districts.map((d) => [d.id, d])),
  levels: {
    quality: QUALITY_TIERS,
    qualityNames: ["Plain", "Good", "Fine", "Exquisite"],
    production: [300, 450, 600, 750],
    pushedFrom: 3,
    advertisingDemand: [1, 1.5, 1.9, 2.2],
  },
  secondCartProduction: 240,
  // Measured Dec 2026: rent, wages, fuel, permits and upkeep come to 7–12 gp a week per cart
  // in every district; a second cart adds a seller, its upkeep and more fuel.
  bake: { ingredientCp: QUALITY_TIERS.map((t) => assumptions.qualityTiers.find((q) => q.tier === t)!.ingredientCostCp), overheadGp: { oneCart: 10, twoCarts: 13 } },
  staff: { vendor: "pell-marrow", secondVendor: "wenna-thistle", runner: "ilsa-varn", secondRunner: "dob-hennick" },
  arrival: {
    base: [{ kind: "reveal", topic: "street", text: "The street has noticed the new pie seller." }],
    perPip: {
      crowd: [
        { kind: "adjust", variable: "rivalHostility", delta: 8 },
        { kind: "thread", threadId: "rival-response", progressDelta: 4 },
      ],
    },
  },
  stages: {
    one: {
      id: "board-one-cart",
      label: "Board game: one cart",
      provenance: P,
      description: "One street cart (or delivery round) and its seller.",
      outlets: { cart: 1, delivery: 1 },
      maxStaff: 2,
      roles: ["vendor", "runner"],
      maxWeeklyProduction: 800,
      allowPushedWorkload: true,
      allowFestivalPush: false,
    },
    two: {
      id: "board-two-carts",
      label: "Board game: two carts",
      provenance: P,
      description: "Two street carts (or delivery rounds) in one district and a seller for each.",
      outlets: { cart: 2, delivery: 2 },
      maxStaff: 2,
      roles: ["vendor", "runner"],
      maxWeeklyProduction: 1000,
      allowPushedWorkload: true,
      allowFestivalPush: false,
    },
  },
  basePlan: {
    name: "Pie cart",
    identity: "",
    operatingDays: 6,
    festivalProductionMultiplier: 1,
    oversight: "weekly",
    compliance: "full",
    constructPublicity: "discreet",
    guild: "none",
    suppliers: 2,
    reserveDays: 2,
    finance: { reserveTargetCp: 0, payoutMode: "dm-only", ownerDrawShare: 0, reinvestAdvertisingShare: 0 },
    standingOrders: {
      protectionDemand: "refuse",
      guildNotice: "refuse",
      largeOrder: "accept",
      dishonestStaff: "warn",
      rivalTricks: "ignore",
      raiseRequest: "partial",
      festivalPitch: "decline",
      supplierExclusive: "decline",
      rivalTruce: "accept",
      charity: "decline",
      fillVacancies: "auto",
    },
  },
  // Crews, thefts and inspections are played at the table (or not at all).
  omittedEvents: ["dilemma-selling-out", "dilemma-waste", "dilemma-busy-corner", "dilemma-cheap-meat", "dilemma-new-recipe", "dilemma-performer", "petty-theft", "strongbox-robbery", "protection-fee-review"],
  frozenThreads: ["extortion", "inspection"],
  trouble: [
    {
      eventId: "guild-pressure:stage-2",
      kind: "guild",
      category: "Guild",
      stat: "law",
      track: null,
      pay: { option: "join-associate", text: "You join the Guild as an associate." },
      pass: {
        option: "refuse",
        extra: () => [
          { kind: "thread", threadId: "guild-pressure", setProgress: 0, setStage: 0, freezeDays: 42 },
          { kind: "adjust", variable: "guildRelation", delta: 6 },
        ],
        text: "You win them over without joining. They leave you be for a while.",
      },
      fail: { option: "refuse", text: "You stay independent, and the Guild remembers it." },
    },
    {
      eventId: "rival-response:stage-4",
      kind: "rival",
      category: "Rival",
      stat: "crowd",
      track: "advertising",
      pay: {
        option: "ignore",
        extra: () => [
          { kind: "cash", amountCp: -1500, category: "losses", note: "Paid the rival's hired hands to stop" },
          { kind: "adjust", variable: "rivalHostility", delta: -20 },
          { kind: "thread", threadId: "rival-response", setProgress: 3, setStage: 1 },
        ],
        text: "You pay 15 gp to make the sabotage stop.",
      },
      pass: {
        option: "ignore",
        extra: () => [
          { kind: "adjust", variable: "rivalHostility", delta: -20 },
          { kind: "thread", threadId: "rival-response", setProgress: 3, setStage: 1 },
        ],
        text: "You catch their saboteur, and they back off.",
      },
      fail: { option: "ignore", text: "You can't prove a thing. The feud goes on." },
    },
  ],
  offers: {
    "large-order": "Opportunity",
    "caravan-commission": "Opportunity",
    "festival-pitch-offer": "Opportunity",
    "supplier-exclusive-offer": "Supplier",
    "rival-truce-offer": "Rival",
    "charity-request": "Opportunity",
    "guild-invitation": "Guild",
  },
  timeline: [
    ["festival-pitch", "Opportunity"],
    ["price-war", "Rival"],
    ["rival-feud", "Rival"],
    ["vandalism", "Rival"],
    ["shortage-cap", "Supplier"],
    ["guild-obstruction", "Guild"],
    ["construct-down", "Chefs"],
    ["kitchen-fire", "Chefs"],
  ],
  starThresholds: [40, 50, 60, 72],
};
