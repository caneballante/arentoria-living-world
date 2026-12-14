/**
 * The players' district handout: what each district looks like from the street and what
 * trading there costs, built from the world's own numbers so it can't drift from the
 * simulation. It is an allow-list like the player view: a district's taste in quality,
 * price sensitivity and other hidden parameters never reach it.
 */
import { basePieCostCp, outletWeeklyCostCp } from "../engine/economy";
import { formatCp } from "../engine/math";
import { DUES_TIERS, type ChannelType } from "../engine/plan";
import { duesQuote, pushDc, tableRules } from "../engine/table";
import type { TablePips, WorldDefinition } from "../engine/types";

export type Fit = "good" | "poor" | null;

export interface HandoutDistrict {
  id: string;
  name: string;
  tagline: string;
  pips: TablePips;
  usualPriceCp: number;
  deliveredPriceCp: number;
  setupCp: number;
  outlets: { type: ChannelType; monthlyCp: number; fit: Fit }[];
  /** Paid in full, for one outlet, a month. */
  lawDuesCp: number;
  gangDuesCp: number;
  pushDc: number;
}

export interface DistrictHandout {
  weeksPerMonth: number;
  districts: HandoutDistrict[];
  outlets: { type: ChannelType; label: string; staff: "seller" | "runner"; piesPerStaffPerDay: number; premiumPct: number }[];
  tiers: { label: string; cpPerPip: number; troubleOn: number; chancePct: number }[];
  push: { baseDc: number; dcPerRivalsPip: number; cpPerBonus: number; maxBonus: number; successPct: number; greatPct: number; greatMargin: number };
  bake: { qualities: { tier: number; label: string; perPieCp: number }[]; rows: { piesPerWeek: number; monthlyCp: number[] }[] };
  kitchen: { rentMonthlyCp: number; piesPerDay: number; piesPerWeek: number; workingDays: number };
  wages: { role: "seller" | "runner"; dayCp: number; monthlyCp: number }[];
}

const sortName = (name: string) => name.replace(/^the /i, "");
const titleCase = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);

export function buildDistrictHandout(world: WorldDefinition): DistrictHandout {
  const rules = tableRules(world);
  const h = rules.handout;
  const a = world.assumptions;
  const weeksPerMonth = rules.daysPerMonth / 7;
  const outletTypes = (Object.keys(world.channels) as ChannelType[]).filter((t) => world.channels[t].trafficShare > 0);
  const delivery = world.channels.delivery;

  const districts = Object.values(world.neighborhoods)
    .filter((n) => rules.pips[n.id])
    .map((n): HandoutDistrict => {
      const plan = { neighborhood: n.id, channels: [{ type: "cart" as const, share: 1 }] };
      return {
        id: n.id,
        name: titleCase(n.name),
        tagline: h.taglines[n.id] ?? "",
        pips: rules.pips[n.id]!,
        usualPriceCp: n.demand.referencePriceCp,
        deliveredPriceCp: Math.round(n.demand.referencePriceCp * delivery.pricePremium),
        setupCp: rules.setupCpPerOutlet[n.id] ?? 0,
        outlets: outletTypes.map((t) => {
          const fit = n.channelFit[t];
          return { type: t, monthlyCp: outletWeeklyCostCp(world, n, t) * weeksPerMonth, fit: fit >= h.fit.good ? "good" : fit < h.fit.poor ? "poor" : null };
        }),
        lawDuesCp: duesQuote(world, plan, "law", "full").monthlyCp,
        gangDuesCp: duesQuote(world, plan, "gangs", "full").monthlyCp,
        pushDc: pushDc(world, n.id),
      };
    })
    .sort((x, y) => x.setupCp - y.setupCp || sortName(x.name).localeCompare(sortName(y.name)));

  const workingDaysPerMonth = h.workingDaysPerWeek * weeksPerMonth;
  const piesPerDay = a.constructs.count * a.constructs.piesPerDayEach;
  const qualities = a.qualityTiers.map((t) => ({ tier: t.tier, label: t.label, perPieCp: basePieCostCp(world, t.tier, h.suppliers) }));

  return {
    weeksPerMonth,
    districts,
    outlets: outletTypes.map((t) => {
      const ch = world.channels[t];
      return { type: t, label: ch.label, staff: ch.staffRole === "runner" ? "runner" : "seller", piesPerStaffPerDay: ch.throughputPerStaff, premiumPct: Math.round((ch.pricePremium - 1) * 100) };
    }),
    tiers: DUES_TIERS.map((t) => ({ label: rules.tierLabels[t], cpPerPip: rules.duesCpPerPip[t], troubleOn: rules.troubleOn[t], chancePct: rules.troubleOn[t] * 5 })),
    push: {
      baseDc: rules.push.baseDc,
      dcPerRivalsPip: rules.push.dcPerRivalsPip,
      cpPerBonus: rules.push.cpPerBonus,
      maxBonus: rules.push.maxBonus,
      successPct: Math.round((rules.push.success - 1) * 100),
      greatPct: Math.round((rules.push.great - 1) * 100),
      greatMargin: rules.push.greatMargin,
    },
    bake: {
      qualities,
      rows: h.bakeRows.map((pies) => ({ piesPerWeek: pies, monthlyCp: qualities.map((q) => pies * weeksPerMonth * q.perPieCp) })),
    },
    kitchen: { rentMonthlyCp: a.kitchenRentShareCpPerWeek * weeksPerMonth, piesPerDay, piesPerWeek: piesPerDay * h.workingDaysPerWeek, workingDays: h.workingDaysPerWeek },
    wages: (["vendor", "runner"] as const).map((role) => ({
      role: role === "vendor" ? ("seller" as const) : ("runner" as const),
      dayCp: a.marketWageCpPerDay[role],
      monthlyCp: a.marketWageCpPerDay[role] * workingDaysPerMonth,
    })),
  };
}

// ---------------------------------------------------------------- rendering

const esc = (s: string | number) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const gp = (cp: number) => esc(formatCp(cp));
const wholeGp = (cp: number) => `${Math.round(cp / 100)}`;
const cpOne = (cp: number) => (Math.round(cp * 10) / 10).toFixed(1);
const num = (n: number) => n.toLocaleString("en-US");
const range = (n: number) => (n === 1 ? "1" : `1–${n}`);

const STATS: { key: keyof TablePips; label: string; means: string }[] = [
  { key: "crowd", label: "Crowd", means: "how many people buy food on the street" },
  { key: "rivals", label: "Rivals", means: "other pie sellers; sets the sales push DC" },
  { key: "danger", label: "Danger", means: "thieves and crews; sets gang dues" },
  { key: "law", label: "Law", means: "the watch and inspectors; sets law dues" },
];

function pips(n: number): string {
  return `<span class="pips" role="img" aria-label="${n} of 3">${[0, 1, 2].map((i) => `<i${i < n ? ' class="on"' : ""}></i>`).join("")}</span>`;
}

function card(d: HandoutDistrict, labels: Record<string, string>): string {
  const outlets = d.outlets
    .map(
      (o) => `<li class="outlet ${o.fit ?? ""}"><span class="o-name">${esc(labels[o.type] ?? o.type)}</span><span class="o-fee">${gp(o.monthlyCp)} a month</span>${
        o.fit === "good" ? '<span class="o-fit">★ sells well</span>' : o.fit === "poor" ? '<span class="o-fit">✗ sells badly</span>' : ""
      }</li>`,
    )
    .join("");
  return `<article class="card">
  <div class="card-head">
    <div><h3>${esc(d.name)}</h3><p class="tag">${esc(d.tagline)}</p></div>
    <p class="price"><b>${esc(d.usualPriceCp)} cp</b><span>usual price</span><span>${esc(d.deliveredPriceCp)} cp delivered</span></p>
  </div>
  <dl class="stats">${STATS.map((s) => `<div><dt>${s.label}</dt><dd>${pips(d.pips[s.key])}</dd></div>`).join("")}</dl>
  <ul class="outlets">${outlets}</ul>
  <dl class="money">
    <div><dt>Open an outlet</dt><dd>${gp(d.setupCp)}</dd></div>
    <div><dt>Law dues</dt><dd>${d.lawDuesCp > 0 ? gp(d.lawDuesCp) : "none"}</dd></div>
    <div><dt>Gang dues</dt><dd>${d.gangDuesCp > 0 ? gp(d.gangDuesCp) : "none"}</dd></div>
    <div><dt>Push DC</dt><dd>${esc(d.pushDc)}</dd></div>
  </dl>
</article>`;
}

const ORDER_BLANKS = ["District", "Outlets", "Pies a week", "Quality", "Price", "Sellers and runners", "Law dues", "Gang dues", "Sales push: who, which skill, gold spent"];

const FONTS = '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Alegreya+Sans:ital,wght@0,400;0,500;0,700;0,800;1,400&family=Grenze+Gotisch:wght@600&display=swap" rel="stylesheet">';

const CSS = `/* VOICE occasion, a printed handout passed round a game table
   IDEA a trade broadsheet of the city's districts, one tile per district like a board game's map key
   PICTURE the eight district tiles: pips, usual price and outlet chips that show fit at a glance
   COLOUR white paper, warm black ink, pie-crust amber for pips, green for sells well, brick red for sells badly
   TYPE Grenze Gotisch for names + Alegreya Sans for everything else
   LAYOUT sheet one: masthead with the key, then a 2×4 grid of tiles (one column on phones); sheet two: rules in two columns */
:root{color-scheme:light dark;--bg:light-dark(#ffffff,#16130f);--ink:light-dark(#1f1a15,#f1ebe2);--muted:light-dark(#62584e,#b3a89a);--rule:light-dark(#ddd4c8,#3d352d);--soft:light-dark(#f7f1e8,#211c17);--crust:light-dark(#b8661c,#e39a4f);--good:light-dark(#2d6a3c,#7cc98f);--poor:light-dark(#a3291f,#f08a7f)}
:root[data-theme=light]{color-scheme:light}
:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.45 "Alegreya Sans",system-ui,sans-serif;overflow-x:clip}
.sheet{max-width:1120px;margin:0 auto;padding-block:clamp(24px,4vw,48px);padding-left:max(5vw,16px,env(safe-area-inset-left,0px));padding-right:max(5vw,16px,env(safe-area-inset-right,0px))}
.sheet+.sheet{border-top:1px solid var(--rule)}
h1,h3{font-family:"Grenze Gotisch",Georgia,serif;font-weight:600;letter-spacing:-.01em;line-height:1.05;margin:0}
h1{font-size:clamp(40px,6vw,56px)}
h2{font-size:22px;line-height:1.15;margin:0 0 8px;font-weight:800}
p{margin:0}
.mast{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.25fr);gap:12px 40px;align-items:end;padding-bottom:18px;border-bottom:2px solid var(--ink)}
.mast .sub{color:var(--muted);margin-top:6px;font-size:17px}
.key{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 24px;margin:0;font-size:15px}
.key div{display:flex;gap:8px;align-items:baseline}
.key dt{font-weight:700;white-space:nowrap}
.key dd{margin:0;color:var(--muted)}
.cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin-top:20px}
.card{border:1.5px solid var(--ink);border-radius:6px;padding:14px 16px 12px;display:flex;flex-direction:column;gap:10px;break-inside:avoid}
.card-head{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:14px}
.card h3{font-size:30px}
.tag{color:var(--muted);font-style:italic;margin-top:4px;font-size:15px}
.price{text-align:right;display:flex;flex-direction:column;line-height:1.2;font-size:14px;color:var(--muted)}
.price b{font-size:26px;color:var(--ink);font-weight:800;white-space:nowrap}
.price span{white-space:nowrap}
.stats{display:grid;grid-template-columns:repeat(4,max-content);justify-content:space-between;gap:6px 14px;margin:0;padding:8px 0;border-block:1px solid var(--rule)}
.stats div{display:flex;align-items:center;gap:8px}
.stats dt{font-weight:700;font-size:15px}
.stats dd{margin:0}
.pips{display:inline-flex;gap:4px}
.pips i{width:13px;height:13px;border-radius:50%;border:1.5px solid var(--crust)}
.pips i.on{background:var(--crust)}
.outlets{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.outlet{border:1px solid var(--rule);border-radius:4px;padding:6px 8px;display:flex;flex-direction:column;line-height:1.25;font-size:14px}
.o-name{font-weight:700}
.o-fee{color:var(--muted);white-space:nowrap}
.o-fit{font-weight:700;font-size:13px;margin-top:2px}
.outlet.good{border:2px solid var(--good)}
.outlet.good .o-fit{color:var(--good)}
.outlet.poor{border:2px dashed var(--poor)}
.outlet.poor .o-fit{color:var(--poor)}
.money{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:0;font-size:14px}
.money dt{color:var(--muted);line-height:1.2}
.money dd{margin:0;font-weight:800;font-size:17px;white-space:nowrap}
.taste{margin-top:18px;font-size:18px;font-weight:700}
.taste span{font-weight:400;color:var(--muted)}
.cols{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:28px 40px;margin-top:20px}
.col{display:flex;flex-direction:column;gap:24px}
section p+p,section p+ul,section p+ol,section ul+p,section ol+p,section .scroll+p{margin-top:8px}
.scroll{overflow-x:auto}
table{border-collapse:collapse;width:100%;font-size:15px}
th,td{padding:5px 8px;text-align:right;border-bottom:1px solid var(--rule);font-variant-numeric:tabular-nums}
th{font-weight:700;vertical-align:bottom;line-height:1.15}
th:first-child,td:first-child{text-align:left}
thead th{border-bottom:2px solid var(--ink)}
th small{display:block;font-weight:400;color:var(--muted);font-size:13px}
tr.per td{color:var(--muted);border-bottom:0}
ul.plain,ol{margin:0;padding-left:20px}
li+li{margin-top:4px}
.note{color:var(--muted);font-size:15px}
.steps li::marker{font-weight:800}
.orders{margin-top:28px;padding:14px 16px 18px;border:1.5px solid var(--ink);border-radius:6px;break-inside:avoid}
.blanks{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px 24px}
.blanks div{height:46px;border-bottom:1px solid var(--muted);display:flex;align-items:flex-start}
.blanks span{font-size:14px;color:var(--muted)}
.foot{margin-top:22px;padding-top:10px;border-top:1px solid var(--rule);color:var(--muted);font-size:14px}
.print{font:inherit;font-weight:700;padding:8px 16px;border:1.5px solid var(--ink);border-radius:4px;background:var(--bg);color:var(--ink);cursor:pointer}
@media(max-width:860px){.mast{grid-template-columns:minmax(0,1fr)}.cols{grid-template-columns:minmax(0,1fr)}}
@media(max-width:700px){.cards{grid-template-columns:minmax(0,1fr)}.blanks{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:480px){.stats{grid-template-columns:repeat(2,max-content);justify-content:start;gap:6px 24px}.money{grid-template-columns:repeat(2,minmax(0,1fr))}.key{grid-template-columns:minmax(0,1fr)}.outlets{grid-template-columns:minmax(0,1fr)}.outlet{flex-direction:row;flex-wrap:wrap;gap:0 10px}}
@page{margin:10mm}
@media print{
:root{color-scheme:light;--bg:#fff;--ink:#1f1a15;--muted:#5a5047;--rule:#cfc5b8;--crust:#b8661c;--good:#2d6a3c;--poor:#a3291f}
body{font-size:9pt;line-height:1.3}
.sheet{max-width:none;padding:0}
.sheet+.sheet{border-top:0;break-before:page}
.no-print{display:none}
h1{font-size:28pt}
h2{font-size:12pt;margin-bottom:4pt}
.mast{gap:4pt 18pt;padding-bottom:8pt;grid-template-columns:minmax(0,.9fr) minmax(0,1.3fr)}
.mast .sub{font-size:9.5pt;margin-top:3pt}
.key{font-size:8.5pt;gap:1pt 12pt}
.cards{gap:7pt;margin-top:9pt}
.card{padding:7pt 9pt 6pt;gap:5pt;border-width:1pt}
.card h3{font-size:17pt}
.tag{font-size:8.5pt;margin-top:2pt}
.price{font-size:7.5pt}
.price b{font-size:14pt}
.stats{padding:4pt 0;gap:3pt 8pt}
.stats dt{font-size:8.5pt}
.pips i{width:8pt;height:8pt;border-width:1pt}
.pips{gap:2.5pt}
.outlets{gap:4pt}
.outlet{padding:3pt 5pt;font-size:8pt}
.o-fit{font-size:7.5pt;margin-top:0}
.outlet.good,.outlet.poor{border-width:1.5pt}
.money{font-size:7.5pt;gap:4pt}
.money dd{font-size:10pt}
.taste{font-size:10pt;margin-top:8pt}
.cols{grid-template-columns:repeat(2,minmax(0,1fr));gap:14pt 22pt;margin-top:0;font-size:10pt}
.cols h2{font-size:14pt}
.col{gap:16pt}
table{font-size:8.5pt}
.cols table{font-size:9.5pt}
.cols th small{font-size:8pt}
th,td{padding:2.5pt 5pt}
th small{font-size:7.5pt}
.note{font-size:8.5pt}
.cols .note{font-size:9pt}
li+li{margin-top:2pt}
.orders{margin-top:18pt;padding:8pt 10pt 10pt;border-width:1pt}
.blanks{gap:4pt 16pt}
.blanks div{height:30pt}
.blanks span{font-size:8.5pt}
.foot{font-size:8pt;margin-top:10pt;padding-top:5pt}
}`;

export interface HandoutRenderOptions {
  /** A whole HTML document (for the app); otherwise the page's content only. */
  standalone?: boolean;
  /** Show a Print button (the app only: sandboxed pages can't print). */
  printButton?: boolean;
}

export function renderDistrictHandout(h: DistrictHandout, opts: HandoutRenderOptions = {}): string {
  const labels = Object.fromEntries(h.outlets.map((o) => [o.type, o.label]));
  const staffed = h.outlets.map((o) => {
    const who = o.staff === "runner" ? "runner" : "seller";
    const extra = o.premiumPct > 0 ? `; customers pay ${o.premiumPct}% more` : "";
    return `<li><b>${esc(o.label)}</b>: one ${who} sells about ${esc(o.piesPerStaffPerDay)} pies a day${esc(extra)}.</li>`;
  });
  const wage = (role: "seller" | "runner") => h.wages.find((w) => w.role === role)!;
  const p = h.push;

  const head = `<title>Arentoria districts</title>
<meta name="claude:search" content="A printable two-page player handout for a tabletop campaign's pie business: one tile per city district with crowd, rivals, danger and law pips, usual pie price, outlet fees and fit, plus a bake-cost grid, wages, monthly dues tiers with d20 trouble odds and sales-push rules. Reads like a board game's district reference card.">
<meta name="claude:viewport-fit-sides" content="cover">
${FONTS}
<style>${CSS}</style>`;

  const body = `<main>
<div class="sheet">
  <header class="mast">
    <div>
      <h1>Arentoria districts</h1>
      <p class="sub">Where the business can trade, and what it costs. Prices are a month of ${esc(h.weeksPerMonth)} weeks.</p>
    </div>
    <dl class="key">
      ${STATS.map((s) => `<div><dt>${s.label}</dt><dd>${esc(s.means)}</dd></div>`).join("")}
      <div><dt>Usual price</dt><dd>what locals expect to pay for a pie</dd></div>
      <div><dt>Dues</dt><dd>paid in full, per outlet, a month</dd></div>
    </dl>
  </header>
  <div class="cards">
    ${h.districts.map((d) => card(d, labels)).join("\n    ")}
  </div>
  <p class="taste">Every district has its own taste. <span>Find out what sells.</span></p>
  ${opts.printButton ? '<p class="no-print" style="margin-top:16px"><button class="print" type="button" onclick="window.print()">Print the handout</button></p>' : ""}
</div>

<div class="sheet">
  <div class="cols">
    <div class="col">
      <section>
        <h2>Baking</h2>
        <p>Ingredients and fuel for a month, in gold. Choose how many pies a week and how good; you're committed for the month.</p>
        <div class="scroll"><table>
          <thead><tr><th>Pies a week</th>${h.bake.qualities.map((q) => `<th>${esc(q.tier)}<small>${esc(q.label)}</small></th>`).join("")}</tr></thead>
          <tbody>
            ${h.bake.rows.map((r) => `<tr><td>${num(r.piesPerWeek)}</td>${r.monthlyCp.map((c) => `<td>${wholeGp(c)}</td>`).join("")}</tr>`).join("\n            ")}
            <tr class="per"><td>Per pie (cp)</td>${h.bake.qualities.map((q) => `<td>${cpOne(q.perPieCp)}</td>`).join("")}</tr>
          </tbody>
        </table></div>
        <p class="note">The kitchen bakes up to ${num(h.kitchen.piesPerDay)} pies a day: ${num(h.kitchen.piesPerWeek)} a week over ${esc(h.kitchen.workingDays)} days.</p>
      </section>
      <section>
        <h2>Every month you also pay</h2>
        <ul class="plain">
          <li><b>The kitchen</b>: ${gp(h.kitchen.rentMonthlyCp)}.</li>
          <li><b>Each seller</b>: about ${gp(wage("seller").monthlyCp)} (${esc(wage("seller").dayCp)} cp a working day). <b>Each runner</b>: about ${gp(wage("runner").monthlyCp)} (${esc(wage("runner").dayCp)} cp a day).</li>
          <li><b>Each outlet</b>: its monthly fee and its dues, on the district's tile.</li>
        </ul>
        <p>Opening an outlet is paid once, at the table. Moving to another district means opening again. Keep about two weeks of costs in the account for a bad week.</p>
      </section>
      <section>
        <h2>Staffing an outlet</h2>
        <ul class="plain">${staffed.join("")}</ul>
      </section>
    </div>
    <div class="col">
      <section>
        <h2>Law and gangs</h2>
        <p>Each month the business pays dues to the law (permits, inspectors, the watch) and to the street (the crews). Dues are per outlet, per pip of the district's Law or Danger. Pay less and the month's d20 is more likely to bring trouble.</p>
        <div class="scroll"><table>
          <thead><tr><th>You choose</th><th>Per pip, per outlet</th><th>Trouble on the d20</th></tr></thead>
          <tbody>
            ${h.tiers.map((t) => `<tr><td>${esc(t.label)}</td><td>${t.cpPerPip > 0 ? gp(t.cpPerPip) : "nothing"}</td><td>${range(t.troubleOn)} <span class="note">(${t.chancePct}%)</span></td></tr>`).join("\n            ")}
          </tbody>
        </table></div>
        <p>Roll once for the law and once for the gangs. Trouble means a fine, a closed outlet or worse; the DM decides. A district with no Law pips has no law dues and no law roll.</p>
      </section>
      <section>
        <h2>Sales push</h2>
        <p>Once a month one character pitches the business with a skill check that fits the pitch: Persuasion, Performance, whatever you can argue for.</p>
        <ul class="plain">
          <li><b>DC</b> ${esc(p.baseDc)} + ${esc(p.dcPerRivalsPip)} per Rivals pip (on each tile).</li>
          <li><b>Spend</b> ${gp(p.cpPerBonus)} on samples, criers or favours for each +1, up to +${esc(p.maxBonus)}.</li>
          <li><b>Success</b>: ${esc(p.successPct)}% more customers this month.</li>
          <li><b>Beat the DC by ${esc(p.greatMargin)}</b> or roll a natural 20: ${esc(p.greatPct)}% more.</li>
        </ul>
        <p>Extra customers only buy pies you baked, so bake for the crowd you expect.</p>
      </section>
      <section>
        <h2>Each month at the table</h2>
        <ol class="steps">
          <li>Choose the district, outlets, pies a week, quality, price, staff and dues.</li>
          <li>Roll for the law, the gangs and the sales push.</li>
          <li>The DM rules on any trouble.</li>
          <li>The DM runs the month and hands you the results, with your rolls.</li>
        </ol>
      </section>
    </div>
  </div>
  <section class="orders">
    <h2>This month's orders</h2>
    <div class="blanks">${ORDER_BLANKS.map((l) => `<div><span>${esc(l)}</span></div>`).join("")}</div>
  </section>
  <p class="foot">House rules for the party's pie business. The DM may change any number here.</p>
</div>
</main>`;

  if (!opts.standalone) return `${head}\n${body}\n`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${head}
</head>
<body>
${body}
</body>
</html>
`;
}
