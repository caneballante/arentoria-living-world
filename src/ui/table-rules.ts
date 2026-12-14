/**
 * Client-side arithmetic for the DM's table rules (the server's numbers arrive in the
 * catalog; the engine's own helpers in src/engine/table.ts do the charging).
 */
import type { BusinessPlanInput, Catalog } from "./types";

export type TableCatalog = NonNullable<Catalog["table"]>;
export type TableTrack = "law" | "gangs";
export type DuesTierId = "full" | "little-short" | "lot-short" | "nothing";

export const TRACK_LABEL: Record<TableTrack, string> = { law: "Law", gangs: "Gangs" };
export const TRACK_STAT: Record<TableTrack, string> = { law: "Law", gangs: "Danger" };

export function duesFor(table: TableCatalog, plan: Pick<BusinessPlanInput, "neighborhood" | "channels">, track: TableTrack, tierId: string) {
  const pips = table.pips[plan.neighborhood]?.[track === "law" ? "law" : "danger"] ?? 0;
  const outlets = Math.max(1, plan.channels.filter((c) => c.share > 0).length);
  const tier = table.tiers.find((t) => t.id === tierId) ?? table.tiers[0]!;
  return { pips, outlets, tier, monthlyCp: tier.cpPerPip * pips * outlets, troubleOn: pips > 0 ? tier.troubleOn : 0 };
}

export function pushDcFor(table: TableCatalog, district: string): number {
  return table.push.baseDc + table.push.dcPerRivalsPip * (table.pips[district]?.rivals ?? 0);
}

export const pipDots = (n: number) => "●".repeat(n) + "○".repeat(Math.max(0, 3 - n));
