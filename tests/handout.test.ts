/**
 * The players' district handout is built from the world's own numbers: its pips follow the
 * simulation, its prices are what the simulation charges, and nothing hidden leaks onto it.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { weeklyFixedCosts } from "../src/engine/economy";
import { CHANNEL_TYPES, parsePlan } from "../src/engine/plan";
import { createInitialState } from "../src/engine/simulate";
import type { TablePips } from "../src/engine/types";
import { buildDistrictHandout, renderDistrictHandout } from "../src/views/handout";
import { buildLogSheet, renderLogSheet, RESULT_COLUMNS } from "../src/views/log-sheet";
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

  it("prints the cards and the rules, and the app's Print button and links only when asked", () => {
    const page = renderDistrictHandout(handout, { standalone: true, appLinks: true });
    expect(page.startsWith("<!doctype html>")).toBe(true);
    expect(page).toContain("window.print()");
    expect(page).toContain('href="/handout/log"');
    for (const d of handout.districts) expect(page).toContain(`<h3>${d.name.replace("&", "&amp;")}</h3>`);
    for (const h of ["Baking", "Sellers and runners", "Law and gangs", "Sales push", "Each month at the table"]) expect(page).toContain(h);
    const fragment = renderDistrictHandout(handout);
    expect(fragment.startsWith("<title>")).toBe(true);
    expect(fragment).not.toContain("window.print()");
    // The Shades has no Law pips: no law dues.
    expect(handout.districts.find((d) => d.id === "shades")).toMatchObject({ lawDuesCp: 0, setupCp: 1000 });
  });
});

describe("the monthly log sheet", () => {
  const sheet = buildLogSheet(world);
  const page = renderLogSheet(sheet, { standalone: true, appLinks: true });

  it("offers every choice the party makes, from the world's own lists", () => {
    for (const d of handout.districts) expect(page).toContain(d.name);
    for (const o of handout.outlets) expect(page).toContain(o.label);
    for (const q of world.assumptions.qualityTiers) expect(page).toContain(q.label.replace("&", "&amp;"));
    expect(page).toContain("trouble on a 1");
    expect(page).toContain("trouble on 1–10");
    expect(page).toContain("+25% customers");
    expect(page).toContain("+1 per 5 gp");
    expect(page).toContain("14 gp"); // the kitchen, printed in
  });

  it("logs a row a week in the order of the app's week table, and a row a month for the year", () => {
    const rows = (cls: string) => page.slice(page.indexOf(`<table class="${cls}">`)).split("</table>")[0]!;
    expect(rows("weeks").match(/<tr><td>\d+<\/td>/g)).toHaveLength(handout.weeksPerMonth);
    expect(rows("year").match(/<tr><td>\d+<\/td>/g)).toHaveLength(world.calendar.months.length);
    // Each column also names the app's own column, so the DM can read straight across.
    expect(RESULT_COLUMNS.map((c) => c.app)).toEqual(["Produced", "Sold", "Waste", "Revenue", "Costs", "Profit", "Paid party", "Cash"]);
    const app = readFileSync(resolve(__dirname, "../src/ui/ResultsView.tsx"), "utf8");
    expect(app).toContain(`<th>Week</th>${RESULT_COLUMNS.map((c) => `<th>${c.app}</th>`).join("")}`);
    expect(page).toContain('href="/handout"');
  });
});
