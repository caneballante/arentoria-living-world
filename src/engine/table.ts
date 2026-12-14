/**
 * The DM's table rules: what the business pays each month for law and gangs, the d20 range
 * that means trouble, and the sales-push check. Pure helpers; the numbers are world data
 * (`WorldDefinition.tableRules`), so they can be tuned without touching the engine.
 */
import type { BusinessPlan, DuesTier } from "./plan";
import type { TablePips, TableRules, WorldDefinition } from "./types";

export type TableTrack = "law" | "gangs";
/** Knowledge topic for the month's dice, so reports can show them as rolled at the table. */
export const TABLE_ROLL_TOPIC = "table-roll";
export type PushOutcome = "fail" | "success" | "great";

export function tableRules(world: WorldDefinition): TableRules {
  if (!world.tableRules) throw new Error("This world has no table rules for law, gangs and sales pushes.");
  return world.tableRules;
}

export function districtPips(world: WorldDefinition, districtId: string): TablePips {
  return tableRules(world).pips[districtId] ?? { crowd: 0, law: 0, danger: 0, rivals: 0 };
}

/** Outlets the business is running (each one is another pitch to license and to protect). */
export function outletCount(plan: Pick<BusinessPlan, "channels">): number {
  return Math.max(1, plan.channels.filter((c) => c.share > 0).length);
}

export interface DuesQuote {
  track: TableTrack;
  tier: DuesTier;
  label: string;
  /** The district's Law pips (law) or Danger pips (gangs). */
  pips: number;
  outlets: number;
  monthlyCp: number;
  weeklyCp: number;
  /** Trouble on a d20 roll of this or lower; 0 when the district has no pips (no roll). */
  troubleOn: number;
}

/** What a dues tier costs this plan, and the d20 range that means trouble. */
export function duesQuote(world: WorldDefinition, plan: Pick<BusinessPlan, "neighborhood" | "channels" | "atTheTable">, track: TableTrack, tier?: DuesTier): DuesQuote {
  const r = tableRules(world);
  const t = tier ?? plan.atTheTable?.[track] ?? "full";
  const pips = districtPips(world, plan.neighborhood)[track === "law" ? "law" : "danger"];
  const outlets = outletCount(plan);
  const monthlyCp = r.duesCpPerPip[t] * pips * outlets;
  return { track, tier: t, label: r.tierLabels[t], pips, outlets, monthlyCp, weeklyCp: (monthlyCp * 7) / r.daysPerMonth, troubleOn: pips > 0 ? r.troubleOn[t] : 0 };
}

export function isTrouble(quote: Pick<DuesQuote, "troubleOn">, d20: number): boolean {
  return d20 <= quote.troubleOn;
}

export function pushDc(world: WorldDefinition, districtId: string): number {
  const p = tableRules(world).push;
  return p.baseDc + p.dcPerRivalsPip * districtPips(world, districtId).rivals;
}

/** The bonus that gold spent on a push (samples, criers, favours) adds to the check. */
export function pushBonus(world: WorldDefinition, spendCp: number): number {
  const p = tableRules(world).push;
  return Math.min(p.maxBonus, Math.floor(Math.max(0, spendCp) / p.cpPerBonus));
}

/** `total` is the whole check, the spending bonus included. */
export function pushOutcome(world: WorldDefinition, districtId: string, total: number, natural20: boolean): PushOutcome {
  const p = tableRules(world).push;
  const dc = pushDc(world, districtId);
  if (natural20 || total >= dc + p.greatMargin) return "great";
  return total >= dc ? "success" : "fail";
}

export function pushMultiplier(world: WorldDefinition, outcome: PushOutcome): number {
  const p = tableRules(world).push;
  return outcome === "great" ? p.great : outcome === "success" ? p.success : 1;
}
