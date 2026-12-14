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
 * Law and Danger pips are the board game's map pips (they match the simulation's enforcement
 * and crime). Rivals pips follow the simulation's competition: 1 below 0.42, 3 above 0.65.
 */
import type { TableRules } from "../engine/types";
import { proposed } from "../engine/provenance";

export const tableRules: TableRules = {
  provenance: proposed("DM's dice rules for law, gangs and sales pushes (14 Dec 2026)."),
  daysPerMonth: 28,
  pips: {
    commons: { law: 1, danger: 2, rivals: 2 },
    "grand-market": { law: 3, danger: 2, rivals: 3 },
    "high-march": { law: 2, danger: 1, rivals: 1 },
    shades: { law: 0, danger: 3, rivals: 2 },
    stoneback: { law: 1, danger: 2, rivals: 1 },
    scholarium: { law: 2, danger: 1, rivals: 2 },
    "outer-ward": { law: 1, danger: 3, rivals: 2 },
    "crown-ward": { law: 3, danger: 1, rivals: 1 },
  },
  // 3 / 2 / 1 / 0 gp per pip, per outlet, per month.
  duesCpPerPip: { full: 300, "little-short": 200, "lot-short": 100, nothing: 0 },
  // 5%, 10%, 25%, 50%.
  troubleOn: { full: 1, "little-short": 2, "lot-short": 5, nothing: 10 },
  tierLabels: { full: "Pay in full", "little-short": "Pay a little short", "lot-short": "Pay a lot short", nothing: "Pay nothing" },
  push: { baseDc: 10, dcPerRivalsPip: 2, cpPerBonus: 500, maxBonus: 5, success: 1.25, great: 1.5, greatMargin: 10 },
};
