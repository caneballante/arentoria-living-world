/**
 * The party's monthly log sheet: this month's orders, the rolls, the results week by week,
 * and a month-by-month ledger for the year. Every option it prints (districts, outlets,
 * quality tiers, dues, the push) comes from the world, like the district handout.
 */
import { formatCp } from "../engine/math";
import type { WorldDefinition } from "../engine/types";
import { buildDistrictHandout, HANDOUT_PATH, type DistrictHandout } from "./handout";
import { actions, esc, printPage, type PrintPageOptions } from "./print-kit";

export interface LogSheet {
  handout: DistrictHandout;
  monthsPerYear: number;
}

export function buildLogSheet(world: WorldDefinition): LogSheet {
  return { handout: buildDistrictHandout(world), monthsPerYear: world.calendar.months.length };
}

/** The week-by-week results, in the order of the app's week table (Produced, Sold, Waste, Revenue, Costs, Profit, Paid party, Cash). */
export const RESULT_COLUMNS = [
  { label: "Baked", app: "Produced" },
  { label: "Sold", app: "Sold" },
  { label: "Left over", app: "Waste" },
  { label: "Takings", app: "Revenue" },
  { label: "Costs", app: "Costs" },
  { label: "Profit", app: "Profit" },
  { label: "Paid to party", app: "Paid party" },
  { label: "Cash at end", app: "Cash" },
] as const;

const LEDGER_COLUMNS = ["District", "Outlets", "Pies a week", "Quality", "Price", "Sold", "Left over", "Profit", "Cash at end", "Push"];

const tick = (label: string, small = "") => `<span class="opt"><i class="tick"></i><span>${esc(label)}${small ? `<small>${esc(small)}</small>` : ""}</span></span>`;
const field = (label: string, unit = "", cls = "") => `<span class="f ${cls}"><span class="lab">${esc(label)}</span><i class="blank"></i>${unit ? `<span class="unit">${esc(unit)}</span>` : ""}</span>`;
const box = (label: string) => `<span class="bx"><i></i><small>${esc(label)}</small></span>`;
const range = (n: number) => (n === 1 ? "a 1" : `1–${n}`);
const shortTier = (label: string) => {
  const s = label.replace(/^Pay /i, "");
  return s.charAt(0).toUpperCase() + s.slice(1);
};

const PLAN = `/* VOICE occasion, a form the players fill in at the table each month
   IDEA a page from a trader's daybook: boxes to tick, lines to write on, a ruled ledger of the weeks
   PICTURE the week-by-week ledger, the record they read the month back from
   COLOUR white paper, warm black ink, pie-crust amber for the tick boxes and the month's total
   TYPE Grenze Gotisch for the page titles + Alegreya Sans for everything else
   LAYOUT page one: orders, rolls, the ledger of the weeks, notes; page two: one row per month for the year */`;

const CSS = `.log-head{display:grid;grid-template-columns:auto minmax(0,1fr);gap:10px 32px;align-items:end;padding-bottom:14px;border-bottom:2px solid var(--ink)}
.heads{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr) minmax(0,1fr);gap:10px 20px}
.f{display:flex;align-items:flex-end;gap:8px;min-height:34px}
.lab{font-weight:700;white-space:nowrap}
.blank{flex:1;min-width:48px;border-bottom:1px solid var(--muted);height:1.2em}
.unit{color:var(--muted)}
.box{border:1.5px solid var(--ink);border-radius:6px;padding:12px 16px 14px;margin-top:16px;break-inside:avoid}
.box h2{margin-bottom:6px}
.row{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;padding:7px 0;border-top:1px solid var(--rule)}
.row:first-of-type{border-top:0}
.row>.lab{width:96px}
.opts{display:flex;flex-wrap:wrap;gap:6px 16px;flex:1}
.opt{display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.opt small{display:block;color:var(--muted);font-size:13px;line-height:1.1}
.opt>span{line-height:1.15}
.tick{width:15px;height:15px;border:1.5px solid var(--crust);border-radius:3px;flex:none}
.grid{display:grid;gap:4px 24px;padding:6px 0;border-top:1px solid var(--rule)}
.g3{grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,1fr)}
.bare{border:0;padding:0}
.g2{grid-template-columns:repeat(2,minmax(0,1fr))}
.g2 .f,.g3 .f{min-height:30px}
.dues{display:flex;flex-direction:column;gap:6px}
.dues .opts{gap:6px 14px}
.sum{display:flex;flex-wrap:wrap;align-items:flex-end;gap:6px 10px;padding-top:10px;border-top:1px solid var(--rule)}
.bx{display:inline-flex;flex-direction:column;align-items:center;gap:2px}
.bx i{width:64px;height:26px;border:1px solid var(--muted);border-radius:3px}
.bx small{color:var(--muted);font-size:13px}
.op{font-weight:800;padding-bottom:20px}
.bx.fixed>span{height:26px;display:flex;align-items:center;padding:0 4px;font-weight:700}
.rolls{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2.4fr);gap:12px 28px;padding-top:4px}
.roll{display:flex;flex-direction:column;gap:10px}
.roll .opts{flex:none}
.d20{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px}
.d20 h3{width:56px}
.rule{color:var(--muted);font-size:13px;align-self:center}
.roll h3{font-family:inherit;font-weight:800;font-size:17px}
.die{display:flex;align-items:center;gap:8px}
.die i{width:44px;height:30px;border:1.5px solid var(--ink);border-radius:4px}
.push-sum{display:flex;flex-wrap:wrap;align-items:flex-end;gap:6px 10px}
.trouble{margin-top:8px}
table{border-collapse:collapse;width:100%;font-size:15px}
th,td{border:1px solid var(--rule);padding:4px 8px;text-align:left;vertical-align:bottom}
thead th{border-bottom:2px solid var(--ink);font-weight:700;line-height:1.15}
th small{display:block;font-weight:400;color:var(--muted);font-size:13px}
.weeks td{height:40px}
.weeks td:first-child,.weeks th:first-child{width:72px;font-weight:700}
.weeks tfoot td{background:color-mix(in srgb,var(--crust) 12%,var(--bg));border-top:2px solid var(--ink);font-weight:800}
.results{margin-top:20px}
.note{color:var(--muted);font-size:14px;margin-top:6px}
.notes{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px 28px;margin-top:20px}
.lines i{display:block;height:34px;border-bottom:1px solid var(--muted)}
.year td{height:52px}
.year td:first-child,.year th:first-child{width:52px;font-weight:700;text-align:center;vertical-align:middle}
.weeks td:first-child{vertical-align:middle}
.year{margin-top:16px}
@media(max-width:760px){.log-head,.heads,.g3,.g2,.notes,.rolls{grid-template-columns:minmax(0,1fr)}.row>.lab{width:auto}}
@media(max-width:600px){table{font-size:13px}th,td{padding:3px 4px}}
@media print{
.log-head{padding-bottom:6pt;gap:4pt 18pt}
.heads{gap:4pt 14pt}
.f{min-height:20pt;gap:5pt}
.box{padding:6pt 10pt 8pt;margin-top:8pt;border-width:1pt}
.box h2{margin-bottom:2pt}
.row{padding:4pt 0;gap:3pt 10pt}
.row>.lab{width:58pt}
.opts{gap:3pt 11pt}
.opt{gap:4pt}
.opt small{font-size:7pt}
.tick{width:9pt;height:9pt;border-width:1pt}
.grid{padding:3pt 0;gap:2pt 16pt}
.g2 .f,.g3 .f{min-height:20pt}
.sum{padding-top:5pt;gap:3pt 7pt}
.bx i{width:40pt;height:16pt}
.bx small{font-size:7pt}
.op{padding-bottom:11pt}
.bx.fixed>span{height:16pt}
.rolls{gap:6pt 16pt}
.roll{gap:5pt}
.roll h3{font-size:10.5pt}
.d20 h3{width:34pt}
.rule{font-size:7.5pt}
.die i{width:28pt;height:18pt;border-width:1pt}
.trouble{margin-top:4pt}
table{font-size:9pt}
th,td{padding:2pt 5pt}
th small{font-size:7pt}
.weeks td{height:21pt}
.weeks td:first-child,.weeks th:first-child{width:44pt}
.results{margin-top:9pt}
.note{font-size:8pt;margin-top:3pt}
.notes{gap:8pt 18pt;margin-top:9pt}
.lines i{height:18pt}
.year{margin-top:10pt}
.year td{height:46pt}
.year td:first-child,.year th:first-child{width:30pt}
}`;

export function renderLogSheet(sheet: LogSheet, opts: PrintPageOptions = {}): string {
  const h = sheet.handout;
  const p = h.push;
  const weeks = Array.from({ length: h.weeksPerMonth }, (_, i) => i + 1);
  const months = Array.from({ length: sheet.monthsPerYear }, (_, i) => i + 1);
  const cols = RESULT_COLUMNS.map((c) => `<th>${esc(c.label)}${c.app !== c.label ? `<small>${esc(c.app)}</small>` : ""}</th>`).join("");
  const blanks = (n: number) => Array.from({ length: n }, () => "<td></td>").join("");
  const dues = (title: string) =>
    `<div class="dues"><span class="lab">${esc(title)}</span><span class="opts">${h.tiers.map((t) => tick(shortTier(t.label), `trouble on ${range(t.troubleOn)}`)).join("")}</span>${field("Paid", "gp")}</div>`;

  const body = `<div class="sheet">
  <header class="log-head">
    <h1>Monthly log</h1>
    <div class="heads">${field("Month")}${field("Business")}${field("Cash at the start", "gp")}</div>
  </header>

  <section class="box">
    <h2>This month's orders</h2>
    <div class="row"><span class="lab">District</span><span class="opts">${h.districts.map((d) => tick(d.name)).join("")}</span></div>
    <div class="row"><span class="lab">Quality</span><span class="opts">${h.bake.qualities.map((q) => tick(`${q.tier} ${q.label}`)).join("")}</span></div>
    <div class="row"><span class="lab">Outlets</span><span class="opts">${h.outlets.map((o) => field(o.label, "", "count")).join("")}</span></div>
    <div class="grid g2">${field("Pies a week")}${field("Price per pie", "cp")}</div>
    <div class="grid g2">${field("Sellers")}${field("Runners")}</div>
    <div class="grid g2">${dues("Law dues")}${dues("Gang dues")}</div>
    <div class="sum"><span class="lab">Expected costs</span>${box("Baking")}<span class="op">+</span><span class="bx fixed"><span>${esc(formatCp(h.kitchen.rentMonthlyCp))}</span><small>Kitchen</small></span><span class="op">+</span>${box("Wages")}<span class="op">+</span>${box("Outlets")}<span class="op">+</span>${box("Dues")}<span class="op">=</span>${box("Total, gp")}</div>
  </section>

  <section class="box">
    <h2>The rolls</h2>
    <div class="rolls">
      <div class="roll">
        ${["Law", "Gangs"].map((t) => `<div class="d20"><h3>${t}</h3><span class="die"><i></i>d20</span><span class="opts">${tick("Trouble")}${tick("Clear")}</span></div>`).join("")}
      </div>
      <div class="roll push">
        <h3>Sales push</h3>
        <div class="grid g3 bare">${field("Who")}${field("Skill")}${field("Gold spent", "gp")}</div>
        <div class="push-sum">${box("d20")}<span class="op">+</span>${box("Skill bonus")}<span class="op">+</span>${box("Gold bonus")}<span class="op">=</span>${box("Total")}<span class="op">vs</span>${box("DC")}<span class="rule">Gold bonus: +1 per ${esc(formatCp(p.cpPerBonus))}, up to +${esc(p.maxBonus)}</span></div>
        <span class="opts">${tick("Missed")}${tick("Success", `+${p.successPct}% customers`)}${tick(`Natural 20, or beat the DC by ${p.greatMargin}`, `+${p.greatPct}% customers`)}</span>
      </div>
    </div>
    <div class="trouble">${field("Trouble, and what it cost")}</div>
  </section>

  <section class="results">
    <h2>How the month went</h2>
    <div class="scroll"><table class="weeks">
      <thead><tr><th>Week</th>${cols}</tr></thead>
      <tbody>${weeks.map((w) => `<tr><td>${w}</td>${blanks(RESULT_COLUMNS.length)}</tr>`).join("")}</tbody>
      <tfoot><tr><td>Month</td>${blanks(RESULT_COLUMNS.length)}</tr></tfoot>
    </table></div>
    <p class="note">The small names are what the DM's week table calls each column. Next month's starting cash is this month's cash at the end.</p>
  </section>

  <div class="notes">
    <section><h2>What sold, and what didn't</h2><div class="lines"><i></i><i></i><i></i></div></section>
    <section><h2>Next month we'll try</h2><div class="lines"><i></i><i></i><i></i></div></section>
  </div>
  ${actions(opts, [{ href: HANDOUT_PATH, label: "District handout" }])}
</div>

<div class="sheet">
  <header class="log-head">
    <h1>Month by month</h1>
    <div class="heads">${field("Business")}${field("Year")}<span></span></div>
  </header>
  <div class="scroll"><table class="year">
    <thead><tr><th>Month</th>${LEDGER_COLUMNS.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>
    <tbody>${months.map((m) => `<tr><td>${m}</td>${blanks(LEDGER_COLUMNS.length)}</tr>`).join("")}</tbody>
  </table></div>
  <p class="note">Copy one line from each monthly log. Change one thing at a time and you'll see what it did.</p>
</div>`;

  return printPage(
    {
      title: "Monthly log",
      search:
        "A printable two-page monthly log sheet for a tabletop campaign's pie business: tick-box orders for district, outlets, quality, price, staff and dues; boxes for the law, gang and sales-push rolls; a week-by-week ledger of pies baked, sold, left over, takings, costs, profit and cash; and a month-by-month ledger for the year. Like a trader's daybook or a board game's score sheet.",
      plan: PLAN,
      css: CSS,
      body,
    },
    opts,
  );
}
