/**
 * PROVISIONAL rules for the pie cart board game (Jon's design, 1 Dec 2026): three players,
 * eight weeks, a district map, pay-or-roll trouble. Each week players pay up front for the
 * pies they bake (how many, how good: the bake grid) and buy Protection and Advertising
 * upgrades with 10 gp coins; at payday they collect their takings.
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
  /** Gold districts charge more for each +1 on a track. */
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
  /** A failed crew roll puts a Strike in the district. */
  strike?: boolean;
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
  levelCostGp: { standard: number; gold: number };
  moveFeeGp: number;
  secondCartGp: number;
  loan: { amountGp: number; repayGp: number };
  /** Demand multiplier on every cart in a district another player also trades in. */
  crowdedDemandMultiplier: number;
  strikesForShowdown: number;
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
     * Advertising is paid for by the coins on the track, not a weekly bill: each week the
     * cart's criers and posters add this much visibility (the simulation's own ad curve is
     * too gentle to matter in eight weeks). Visibility also draws crews, so it has a cost.
     */
    advertisingVisibility: number[];
    protection: { precautions: boolean; paymentCp: number; guard: boolean }[];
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
  staff: { vendor: string; secondVendor: string; runner: string; secondRunner: string; guard: string };
  /**
   * What the street already knows when a cart arrives in a district (at the start and
   * after every move), so an eight-week game meets its district's trouble: effects for
   * each pip of the district's stat, plus a few for everyone.
   */
  arrival: { base: Effect[]; perPip: Record<"danger" | "law" | "crowd", Effect[]> };
  stages: { one: BusinessStage; two: BusinessStage };
  /** The rest of the plan, the same for every player. */
  basePlan: Omit<BusinessPlanInput, "neighborhood" | "stage" | "quality" | "priceCp" | "weeklyProduction" | "constructWorkload" | "channels" | "staff" | "security" | "advertisingCpPerWeek" | "startingCapitalCp">;
  /** Events left out of the board game: the tracks already make these choices. */
  omittedEvents: string[];
  trouble: TroubleRule[];
  /** Simulation decisions read out as a choice ("accept or decline"), by event id. */
  offers: Record<string, CardCategory>;
  /** Card category for an event or lasting effect, by the first keyword its id contains. */
  categoryKeywords: [string, CardCategory][];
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

const calmCrew = (days: number): Effect[] => [
  { kind: "thread", threadId: "extortion", setProgress: 0, setStage: 0, freezeDays: days },
  { kind: "removeCondition", id: "crew-defiance" },
  { kind: "adjust", variable: "criminalAttention", delta: -15 },
];

/** The fine in an option's own effects (for refunds when the inspector is talked round). */
const fineIn = (p: PendingDecision, optionId: string) =>
  p.options.find((o) => o.id === optionId)?.effects.reduce((a, e) => (e.kind === "cash" && e.amountCp < 0 ? a - e.amountCp : a), 0) ?? 0;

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
  dc: { base: 10, perStat: 2, perLevel: 2, min: 2, max: 20 },
  districts: Object.fromEntries(districts.map((d) => [d.id, d])),
  levels: {
    quality: QUALITY_TIERS,
    qualityNames: ["Plain", "Good", "Fine", "Exquisite"],
    production: [300, 450, 600, 750],
    pushedFrom: 3,
    advertisingVisibility: [0, 4, 7, 10],
    protection: [
      { precautions: false, paymentCp: 0, guard: false },
      { precautions: true, paymentCp: 0, guard: false },
      { precautions: true, paymentCp: 100, guard: false },
      { precautions: true, paymentCp: 100, guard: true },
    ],
  },
  secondCartProduction: 240,
  // Measured Dec 2026: rent, wages, fuel, permits and upkeep come to 7–12 gp a week per cart
  // in every district; a second cart adds a seller, its upkeep and more fuel.
  bake: { ingredientCp: QUALITY_TIERS.map((t) => assumptions.qualityTiers.find((q) => q.tier === t)!.ingredientCostCp), overheadGp: { oneCart: 10, twoCarts: 13 } },
  staff: { vendor: "pell-marrow", secondVendor: "wenna-thistle", runner: "ilsa-varn", secondRunner: "dob-hennick", guard: "tam-greaves" },
  arrival: {
    base: [{ kind: "reveal", topic: "street", text: "The street has noticed the new pie seller." }],
    perPip: {
      danger: [
        { kind: "adjust", variable: "criminalAttention", delta: 12 },
        { kind: "thread", threadId: "extortion", progressDelta: 3.5 },
      ],
      law: [
        { kind: "adjust", variable: "scrutiny", delta: 8 },
        { kind: "thread", threadId: "inspection", progressDelta: 3 },
      ],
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
      description: "One street cart (or delivery round), its seller and (at Protection +3) a guard.",
      outlets: { cart: 1, delivery: 1 },
      maxStaff: 2,
      roles: ["vendor", "runner", "guard"],
      maxWeeklyProduction: 800,
      allowPushedWorkload: true,
      allowFestivalPush: false,
    },
    two: {
      id: "board-two-carts",
      label: "Board game: two carts",
      provenance: P,
      description: "Two street carts (or delivery rounds) in one district, a seller for each and (at Protection +3) a guard.",
      outlets: { cart: 2, delivery: 2 },
      maxStaff: 3,
      roles: ["vendor", "runner", "guard"],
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
  omittedEvents: ["dilemma-selling-out", "dilemma-waste", "dilemma-busy-corner", "dilemma-cheap-meat", "dilemma-new-recipe", "dilemma-performer"],
  trouble: [
    {
      eventId: "extortion:stage-2",
      kind: "crew",
      category: "Crew",
      stat: "danger",
      track: "protection",
      pay: { option: "pay", text: "You pay. It comes out of every payday from now on." },
      pass: { option: "refuse", extra: () => calmCrew(28), text: "You face them down, and they leave you alone for now." },
      fail: { option: "refuse", strike: true, text: "They don't take no for an answer. Strike!" },
    },
    {
      eventId: "extortion:stage-4",
      kind: "crew",
      category: "Crew",
      stat: "danger",
      track: "protection",
      pay: { option: "pay", text: "You pay to end it. It comes out of every payday from now on." },
      pass: { option: "refuse", extra: () => calmCrew(56), text: "You stand firm, and they decide you're not worth it." },
      fail: { option: "refuse", strike: true, text: "They mean it. Strike!" },
    },
    {
      eventId: "inspection:stage-2",
      kind: "watch",
      category: "City Watch",
      stat: "law",
      track: "quality",
      pay: { option: "lenient", text: "You pay a reduced fine and fix what they found." },
      pass: {
        option: "lenient",
        extra: (p) => {
          const fine = fineIn(p, "lenient");
          return fine > 0 ? [{ kind: "cash", amountCp: fine, category: "fines", note: "The inspector was talked out of the fine" }] : [];
        },
        text: "You talk the inspector round: a warning, and no fine.",
      },
      fail: { option: "uphold", text: "The full penalty." },
    },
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
  categoryKeywords: [
    ["extortion", "Crew"],
    ["crew", "Crew"],
    ["protection", "Crew"],
    ["theft", "Crew"],
    ["robbery", "Crew"],
    ["vandal", "Crew"],
    ["inspection", "City Watch"],
    ["licens", "City Watch"],
    ["suspen", "City Watch"],
    ["flag", "City Watch"],
    ["guild", "Guild"],
    ["rival", "Rival"],
    ["feud", "Rival"],
    ["supplier", "Supplier"],
    ["shortage", "Supplier"],
    ["bills", "Supplier"],
    ["construct", "Chefs"],
    ["chef", "Chefs"],
    ["bad-batch", "Chefs"],
    ["staff", "Staff"],
    ["absent", "Staff"],
    ["skimming", "Staff"],
    ["vacancy", "Staff"],
  ],
  starThresholds: [40, 50, 60, 72],
};
