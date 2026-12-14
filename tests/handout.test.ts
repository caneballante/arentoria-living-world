/**
 * The players' district handout is built from the world's own numbers: its pips follow the
 * simulation, its prices are what the simulation charges, and nothing hidden leaks onto it.
 */
import { describe, expect, it } from "vitest";
import { weeklyFixedCosts } from "../src/engine/economy";
import { CHANNEL_TYPES, parsePlan } from "../src/engine/plan";
import { createInitialState } from "../src/engine/simulate";
import type { TablePips } from "../src/engine/types";
import { buildDistrictHandout, renderDistrictHandout } from "../src/views/handout";
import { planOf, run, START, world } from "./helpers";

const handout = buildDistrictHandout(world);
const atTable = { law: "full" as const, gangs: "full" as const };

describe("the district handout", () => {
  it("covers every district with pips that follow the simulation's own numbers", () => {
    expect(handout.districts.map((d) => d.id).sort()).toEqual(Object.keys(world.neighborhoods).sort());
    const simNumber: Record<keyof TablePips, (id: string) => number> = {
      crowd: (id) => world.neighborhoods[id]!.demand.baseDailyCustomers * world.neighborhoods[id]!.footfall,
      rivals: (id) => world.neighborhoods[id]!.competition,
      danger: (id) => world.neighborhoods[id]!.crime,
      law: (id) => world.neighborhoods[id]!.enforcement,
    };
    for (const stat of Object.keys(simNumber) as (keyof TablePips)[]) {
      for (const a of handout.districts) {
        for (const b of handout.districts) {
          // More of the thing never shows fewer pips.
          if (simNumber[stat](a.id) > simNumber[stat](b.id)) expect(a.pips[stat], `${stat}: ${a.id} vs ${b.id}`).toBeGreaterThanOrEqual(b.pips[stat]);
        }
      }
    }
  });

  it("quotes the monthly outlet fees and dues the simulation charges", () => {
    for (const d of handout.districts) {
      for (const o of d.outlets) {
        const plan = parsePlan(planOf("starting-out", { stage: "unrestricted", neighborhood: d.id, channels: [{ type: o.type, share: 1 }], atTheTable: atTable }));
        const lines = weeklyFixedCosts(world, createInitialState(world, plan, { seed: "h", startDay: START }), 0);
        const sum = (cats: string[]) => lines.filter((l) => cats.includes(l.category)).reduce((a, l) => a + l.amountCp, 0);
        expect(sum(["equipment", "stallFees"]) * handout.weeksPerMonth, `${d.id} ${o.type}`).toBe(o.monthlyCp);
        expect(sum(["permits"]) * handout.weeksPerMonth).toBeCloseTo(d.lawDuesCp, 0);
        expect(sum(["protection"]) * handout.weeksPerMonth).toBeCloseTo(d.gangDuesCp, 0);
      }
    }
    expect(handout.outlets.map((o) => o.type)).toEqual(CHANNEL_TYPES.filter((t) => world.channels[t].trafficShare > 0));
  });

  it("prices the bake grid at what a simulated week costs in ingredients and fuel", () => {
    for (const quality of [1, 3, 5]) {
      const result = run(planOf("starting-out", { stage: "unrestricted", quality, startingCapitalCp: 50000, atTheTable: atTable }), `bake-${quality}`, 8);
      const perPie = handout.bake.qualities.find((q) => q.tier === quality)!.perPieCp;
      // Events (a large order, a supplier problem) book their own ingredients, so compare quiet weeks.
      const quiet = result.state.weeks.filter((w) => !result.state.events.some((e) => e.day >= w.startDay && e.day <= w.endDay));
      expect(quiet.length, `quality ${quality}`).toBeGreaterThan(0);
      for (const w of quiet) {
        expect(w.produced).toBeGreaterThan(0);
        // The simulation rounds each day's bill to the copper.
        expect(Math.abs(w.ledger.ingredients + w.ledger.fuel - w.produced * perPie), `quality ${quality} week ${w.index}`).toBeLessThanOrEqual(7);
      }
    }
    const row = handout.bake.rows.find((r) => r.piesPerWeek === 450)!;
    expect(row.monthlyCp.map((c) => Math.round(c / 100))).toEqual([24, 39, 61, 107, 191]);
  });

  it("never shows a district's taste, which outlet sells there, or its hidden description", () => {
    const html = renderDistrictHandout(handout, { standalone: true });
    for (const d of handout.districts) {
      expect(Object.keys(d).sort()).toEqual(["deliveredPriceCp", "gangDuesCp", "id", "lawDuesCp", "name", "outlets", "pips", "pushDc", "setupCp", "tagline", "usualPriceCp"]);
      for (const o of d.outlets) expect(Object.keys(o).sort()).toEqual(["monthlyCp", "type"]);
      expect(d.tagline).not.toMatch(/quality|premium|fine|exquisite|scrap|gristle|deliver|cart|stall/i);
      expect(html).toContain(d.tagline);
      expect(html).not.toContain(world.neighborhoods[d.id]!.description);
    }
    expect(html).not.toMatch(/sells (well|badly)/);
  });

  it("prints the cards and the rules, and a Print button only when asked", () => {
    const page = renderDistrictHandout(handout, { standalone: true, printButton: true });
    expect(page.startsWith("<!doctype html>")).toBe(true);
    expect(page).toContain("window.print()");
    for (const d of handout.districts) expect(page).toContain(`<h3>${d.name.replace("&", "&amp;")}</h3>`);
    for (const h of ["Baking", "Law and gangs", "Sales push", "Each month at the table", "This month's orders"]) expect(page).toContain(h);
    const fragment = renderDistrictHandout(handout);
    expect(fragment.startsWith("<title>")).toBe(true);
    expect(fragment).not.toContain("window.print()");
    // The Shades has no Law pips: no law dues.
    expect(handout.districts.find((d) => d.id === "shades")).toMatchObject({ lawDuesCp: 0, setupCp: 1000 });
  });
});
