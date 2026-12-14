/**
 * The DM's table rules for law, gangs and sales pushes (agreed 14 Dec 2026). PROPOSED numbers:
 * tune freely.
 *
 * Each month the business pays dues for law and for gangs, per outlet, scaled by the
 * district's Law or Danger pips. Paying less raises the chance of trouble on a d20, slowly at
 * first and then steeply, so paying a little short is sometimes the smart bet. Trouble is
 * ruled at the table and recorded as money or days closed. A sales push is a skill check
 * against a DC set by the district's Rivals; success brings more customers for the month.
 *
 * Crowd, Law and Danger pips are the board game's map pips (they follow the simulation's
 * customers × footfall, enforcement and crime). Rivals pips follow the simulation's
 * competition: 1 below 0.42, 3 above 0.65.
 *
 * Opening an outlet costs the board game's entry fee for the district, collected at the table
 * (agreed 14 Dec 2026). The simulation has no setup cost, so it never charges this.
 */
import type { TableRules } from "../engine/types";
import { proposed } from "../engine/provenance";

export const tableRules: TableRules = {
  provenance: proposed("DM's dice rules for law, gangs and sales pushes (14 Dec 2026)."),
  daysPerMonth: 28,
  pips: {
    commons: { crowd: 2, law: 1, danger: 2, rivals: 2 },
    "grand-market": { crowd: 3, law: 3, danger: 2, rivals: 3 },
    "high-march": { crowd: 1, law: 2, danger: 1, rivals: 1 },
    shades: { crowd: 2, law: 0, danger: 3, rivals: 2 },
    stoneback: { crowd: 2, law: 1, danger: 2, rivals: 1 },
    scholarium: { crowd: 2, law: 2, danger: 1, rivals: 2 },
    "outer-ward": { crowd: 2, law: 1, danger: 3, rivals: 2 },
    "crown-ward": { crowd: 1, law: 3, danger: 1, rivals: 1 },
  },
  setupCpPerOutlet: {
    shades: 1000,
    commons: 2000,
    stoneback: 2000,
    "outer-ward": 2000,
    scholarium: 3000,
    "grand-market": 4000,
    "high-march": 6000,
    "crown-ward": 8000,
  },
  // 3 / 2 / 1 / 0 gp per pip, per outlet, per month.
  duesCpPerPip: { full: 300, "little-short": 200, "lot-short": 100, nothing: 0 },
  // 5%, 10%, 25%, 50%.
  troubleOn: { full: 1, "little-short": 2, "lot-short": 5, nothing: 10 },
  tierLabels: { full: "Pay in full", "little-short": "Pay a little short", "lot-short": "Pay a lot short", nothing: "Pay nothing" },
  push: { baseDc: 10, dcPerRivalsPip: 2, cpPerBonus: 500, maxBonus: 5, success: 1.25, great: 1.5, greatMargin: 10 },
  handout: {
    // The board game's taglines, minus anything about the quality a district likes or which
    // outlet sells there: the players find those out (DM, 14 Dec 2026).
    taglines: {
      "crown-ward": "Officials and great houses. Rich orders, strict rules.",
      "high-march": "Wealthy homes behind high walls. Few people on the street.",
      "grand-market": "The biggest crowds in the city. The Guild is everywhere.",
      scholarium: "Students count every copper but come back daily.",
      commons: "Crowded and hungry. Tight purses, lots of cheap rivals.",
      stoneback: "Workshop crews buy at the yard gates. Few rivals.",
      "outer-ward": "Homes and lodgings. A familiar seller does steady trade.",
      shades: "Many people, little money. Regulars stay loyal; crews everywhere.",
    },
    bakeRows: [300, 450, 600, 750, 900, 1200],
    suppliers: 2,
    workingDaysPerWeek: 6,
  },
};
