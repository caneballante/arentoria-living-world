/**
 * Law and gangs settled at the table: the business pays the dues the party chose, the
 * simulation stops running its own inspections, rackets and theft, and the DM records the
 * month's dice (and what any trouble cost) before moving the clock.
 */
import { describe, expect, it } from "vitest";
import { acknowledge, advance, answer, CampaignError, campaignView, createCampaign, recordRolls, removeRolls, runDraft, type CampaignFile } from "../src/campaign/model";
import { weeklyFixedCosts } from "../src/engine/economy";
import { parsePlan } from "../src/engine/plan";
import { createInitialState } from "../src/engine/simulate";
import { duesQuote, pushDc, pushOutcome } from "../src/engine/table";
import { buildAllReports } from "../src/narrative/weekly-report";
import { planOf, run, START, world } from "./helpers";

const NOW = "2026-12-14T10:00:00Z";
const atTable = (law: "full" | "little-short" | "lot-short" | "nothing" = "full", gangs: "full" | "little-short" | "lot-short" | "nothing" = "full") => ({ law, gangs });

describe("dues and the odds of trouble", () => {
  it("charges 3/2/1/0 gp per pip per outlet a month, with trouble on 1, 1–2, 1–5, 1–10", () => {
    const commons = parsePlan(planOf("starting-out", { stage: "unrestricted", atTheTable: atTable() }));
    expect(duesQuote(world, commons, "law")).toMatchObject({ pips: 1, outlets: 1, monthlyCp: 300, troubleOn: 1 });
    expect(duesQuote(world, commons, "gangs")).toMatchObject({ pips: 2, monthlyCp: 600, troubleOn: 1 });
    expect(duesQuote(world, commons, "gangs", "little-short")).toMatchObject({ monthlyCp: 400, troubleOn: 2 });
    expect(duesQuote(world, commons, "gangs", "lot-short")).toMatchObject({ monthlyCp: 200, troubleOn: 5 });
    expect(duesQuote(world, commons, "gangs", "nothing")).toMatchObject({ monthlyCp: 0, troubleOn: 10 });
    // Two outlets pay twice; the Shades has no Law pips, so no law dues and no law roll.
    const two = parsePlan(planOf("starting-out", { stage: "unrestricted", atTheTable: atTable(), channels: [{ type: "cart", share: 0.5 }, { type: "stall", share: 0.5 }] }));
    expect(duesQuote(world, two, "gangs").monthlyCp).toBe(1200);
    const shades = parsePlan(planOf("starting-out", { neighborhood: "shades", atTheTable: atTable() }));
    expect(duesQuote(world, shades, "law")).toMatchObject({ monthlyCp: 0, troubleOn: 0 });
  });

  it("sets the push DC from the district's Rivals", () => {
    expect(pushDc(world, "grand-market")).toBe(16);
    expect(pushDc(world, "stoneback")).toBe(12);
    expect(pushOutcome(world, "stoneback", 11, false)).toBe("fail");
    expect(pushOutcome(world, "stoneback", 12, false)).toBe("success");
    expect(pushOutcome(world, "stoneback", 22, false)).toBe("great");
    expect(pushOutcome(world, "grand-market", 9, true)).toBe("great");
  });
});

describe("the simulation at the table", () => {
  it("pays the chosen dues instead of permits, certificates and protection, and keeps the paperwork in step", () => {
    const plan = parsePlan(planOf("starting-out", { stage: "unrestricted", atTheTable: atTable("little-short", "full"), security: { precautions: true, protectionPaymentCpPerWeek: 100 } }));
    expect(plan.compliance).toBe("basic");
    const state = createInitialState(world, plan, { seed: "t", startDay: START });
    const lines = weeklyFixedCosts(world, state, 100);
    const total = (cat: string) => lines.filter((l) => l.category === cat).reduce((a, l) => a + l.amountCp, 0);
    expect(total("permits")).toBe(50); // 2 gp a month for one Law pip, a quarter each week
    expect(total("protection")).toBe(150); // 6 gp a month for two Danger pips
    expect(lines.some((l) => /certificate|precautions|Voluntary/i.test(l.note))).toBe(false);
  });

  it("switches off the simulated inspections, rackets and theft", () => {
    const lawAndGangs = /^(inspection|extortion)(:|$)|petty-theft|protection-fee-review|strongbox-robbery/;
    const simulated = run("grand-market-aggressive", "table-off", 26);
    expect(simulated.state.events.some((e) => lawAndGangs.test(e.eventId))).toBe(true);
    const table = run(planOf("grand-market-aggressive", { atTheTable: atTable("nothing", "nothing") }), "table-off", 26);
    expect(table.state.events.filter((e) => lawAndGangs.test(e.eventId))).toEqual([]);
    // Nor do the reports hint at trouble that will never come.
    const lines = buildAllReports(world, table.state).flatMap((r) => r.lines.map((l) => l.text));
    expect(lines.some((t) => /loitering|checking permits/.test(t))).toBe(false);
  });
});

describe("recording the month's rolls", () => {
  const fresh = (): CampaignFile =>
    createCampaign(world, { id: "test", name: "Dawnfire Pies", plan: planOf("starting-out", { stage: "unrestricted", atTheTable: atTable("nothing", "lot-short") }), seed: "rolls-1", startDay: START, startScenario: "starting-out", now: NOW });
  const play = (c: CampaignFile, days: number): CampaignFile => {
    let cur = advance(world, c, days, false, NOW);
    for (let i = 0; i < 20; i++) {
      const r = runDraft(world, cur);
      if (r.status !== "paused") return cur;
      if (r.pausedOnEvent) cur = acknowledge(world, cur, r.pausedOnEvent.id, NOW);
      for (const id of r.blocking) cur = answer(world, cur, id, r.pending.find((p) => p.id === id)!.defaultOptionId, NOW);
    }
    return cur;
  };

  it("turns trouble into money and days closed, and a good push into customers, and says so in the report", () => {
    const c = recordRolls(
      world,
      fresh(),
      {
        law: { d20: 4, trouble: { costCp: 1000, note: "A watch sergeant fined us for trading without papers" } },
        gangs: { d20: 2, trouble: { closedDays: 7, closed: "cart", note: "The Tallow Boys smashed the cart" } },
        push: { who: "Mira", skill: "Performance", check: 13, natural20: false, spendCp: 1000 },
      },
      NOW,
    );
    const played = play(c, 28);
    const r = runDraft(world, played);
    const weeks = r.state.weeks;
    expect(weeks.length).toBe(4);
    expect(weeks[0]!.ledger.fines).toBe(1000);
    expect(weeks[0]!.ledger.advertising).toBeGreaterThanOrEqual(1000);
    // The cart sold nothing while it was smashed, and the push boosted the rest of the month.
    expect(weeks[0]!.sold).toBe(0);
    expect(r.state.history.some((h) => h.effects.some((e) => e.kind === "modifier" && e.id === "table-sales-push" && e.multiplier === 1.25))).toBe(true);
    const report = buildAllReports(world, r.state)[0]!;
    const texts = report.lines.map((l) => l.text);
    expect(texts).toContain("Law: we chose to pay nothing (trouble on 1–10). The roll: 4. Trouble: A watch sergeant fined us for trading without papers. It cost us 10 gp.");
    expect(texts.some((t) => t.startsWith("Gangs: we chose to pay a lot short (trouble on 1–5). The roll: 2. Trouble: The Tallow Boys smashed the cart. Our street cart was out of action for 7 days."))).toBe(true);
    expect(texts).toContain("Sales push: Mira (Performance) rolled 13, +2 for the 10 gp we spent, 15 against DC 14. Success: about 25% more customers this month.");
    expect(report.lines.filter((l) => l.text.startsWith("Law:") || l.text.startsWith("Gangs:") || l.text.startsWith("Sales push:")).every((l) => l.brief && l.basis.includes("Rolled at the table"))).toBe(true);
  });

  it("refuses rolls that don't add up, and can take rolls back before they're published", () => {
    expect(() => recordRolls(world, fresh(), { gangs: { d20: 12, trouble: { costCp: 500, note: "shakedown" } } }, NOW)).toThrow(/isn't trouble/);
    expect(() => recordRolls(world, fresh(), { law: { d20: 3 } }, NOW)).toThrow(/is trouble/);
    const simulated = createCampaign(world, { id: "test", name: "x", plan: planOf("starting-out"), seed: "s", startDay: START, startScenario: "starting-out", now: NOW });
    expect(() => recordRolls(world, simulated, { law: { d20: 15 } }, NOW)).toThrow(CampaignError);
    const c = recordRolls(world, fresh(), { law: { d20: 15 }, gangs: { d20: 19 } }, NOW);
    const view = campaignView(world, c);
    expect(view.rolls).toHaveLength(1);
    expect(view.rolls[0]!.lines).toEqual(["Law: we chose to pay nothing (trouble on 1–10). The roll: 15. No trouble this month.", "Gangs: we chose to pay a lot short (trouble on 1–5). The roll: 19. No trouble this month."]);
    expect(campaignView(world, removeRolls(c, view.rolls[0]!.refId, NOW)).rolls).toEqual([]);
  });
});
