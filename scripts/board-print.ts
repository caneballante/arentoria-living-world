/**
 * The board game's print kit, written from the live rules so the paper always matches the app:
 *
 *   docs/print/player-card.pdf   Letter, landscape. Front: what to circle and pay at Invest.
 *                                Back: the eight-week cart log. Laminate for dry-erase markers.
 *   docs/print/street-roll.pdf   Letter, landscape: two half-letter Street Roll cards.
 *   docs/print/tokens.pdf        Letter: Strikes, Favors, Renown, cart pieces, the week marker.
 *   docs/print/map.pdf           22 × 17 in poster: the districts, the week track, the key rules.
 *
 *   npm run board:print
 *
 * The HTML next to each PDF is its source. PDFs are made with Microsoft Edge (headless); without
 * Edge, open the HTML in a browser and print it with no margins and no headers.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { bakeBillGp, bakePies, gangRange, levelCostGp } from "../src/boardgame/model";
import { dateFromDay } from "../src/engine/calendar";
import { arentoria as world, DEFAULT_START_DAY } from "../src/world";
import { boardGame as board } from "../src/world/boardgame";

const OUT = resolve("docs/print");
const districts = Object.values(board.districts);
const nameOf = (id: string) => (world.neighborhoods[id]?.name ?? id).replace(/^the /, "");
const pct = (m: number) => Math.round((m - 1) * 100);
const quality = board.levels.qualityNames;
const levels = [0, 1, 2, 3].slice(0, board.maxLevel + 1);
const std = board.levelCostGp.standard;
const gold = board.levelCostGp.gold;
const goldNames = districts.filter((d) => d.gold).map((d) => nameOf(d.id));
const rents = districts.filter((d) => d.rentGp > 0).map((d) => `${nameOf(d.id)} ${d.rentGp} gp`);
const ranges = [...new Set(districts.map((d) => gangRange(board, d.id)))].sort((a, b) => a - b);
const rangeText = ranges.map((r) => `1–${r}`).join(" · ");
const shortHandedPies = bakePies(board, 1, 1);
const { blockOn, takeGp, lootGp } = board.gang;
const blockFaces = Array.from({ length: 7 - blockOn }, (_, i) => blockOn + i);
const blockText = blockFaces.length > 1 ? `${blockFaces.slice(0, -1).join(", ")} or ${blockFaces.at(-1)}` : String(blockFaces[0]);
const pot = `everyone's banks − loans − ${board.startingBankGp * 3} gp + 10 gp per Renown, split three ways`;

/** The eight weeks of a game: in-world dates and any festival that brings more customers. */
const weeks = Array.from({ length: board.weeks }, (_, i) => {
  const from = DEFAULT_START_DAY + i * 7;
  const a = dateFromDay(world.calendar, from);
  const b = dateFromDay(world.calendar, from + 6);
  const dates = a.monthName === b.monthName ? `${a.dayOfMonth}–${b.dayOfMonth} ${a.monthName}` : `${a.dayOfMonth} ${a.monthName} – ${b.dayOfMonth} ${b.monthName}`;
  const festivals: { name: string; where: string; pct: number; day: string }[] = [];
  for (let d = from; d <= from + 6; d++) {
    const date = dateFromDay(world.calendar, d);
    for (const f of date.festivals)
      for (const [where, m] of Object.entries(f.demandMultiplier))
        if (m > 1.05) festivals.push({ name: f.name, where: where === "*" ? "everywhere" : nameOf(where), pct: pct(m), day: date.weekdayName });
  }
  return { n: i + 1, dates, festivals };
});

// ---------------------------------------------------------------------------------------------
// Shared look: warm ink on white (light enough for dry-erase and cheap to print).

const css = (w: number, h: number) => `
@page { size: ${w}in ${h}in; margin: 0; }
* { box-sizing: border-box; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
html, body { margin: 0; padding: 0; }
body { font-family: "Segoe UI", system-ui, sans-serif; color: var(--ink); background: #fff; }
:root { --ink: #2a1d14; --muted: #6d5d4e; --line: #3a2a1e; --soft: #cdbda4; --paper: #f6eee0; --red: #9a2f1c; --gold: #a8741a;
  --d1: #4a7a33; --d2: #b8710b; --d3: #a3261b; --t1: #f1f6ea; --t2: #fcf3e2; --t3: #fae9e5; }
.page { width: ${w}in; height: ${h}in; position: relative; overflow: hidden; break-after: page; }
.page:last-child { break-after: auto; }
.display { font-family: "Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif; }
.kicker { font-size: 9pt; letter-spacing: .18em; text-transform: uppercase; color: var(--red); font-weight: 600; }
table { border-collapse: collapse; }
`;

const doc = (title: string, w: number, h: number, extraCss: string, body: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><style>${css(w, h)}${extraCss}</style></head><body>${body}</body></html>`;

// ---------------------------------------------------------------------------------------------
// Player card: front (Invest) and back (the log).

const stars = (n: number) => (n ? `<span class="q">${"★".repeat(n)}</span>` : "");

function bakeTable(carts: 1 | 2) {
  const head = levels.map((pr) => `<th>${bakePies(board, pr, carts)}<small>pies</small></th>`).join("");
  const rows = quality
    .map((q, qi) => `<tr><th>${q}${stars(qi)}</th>${levels.map((pr) => `<td>${bakeBillGp(board, qi, pr, carts)}</td>`).join("")}</tr>`)
    .join("");
  return `<table class="bake"><caption>${carts === 1 ? "One cart" : "Two carts"}</caption><thead><tr><th class="corner">gp</th>${head}</tr></thead><tbody>${rows}</tbody></table>`;
}

const weeklyCell = (lvl: number, fx: string) =>
  lvl === 0
    ? `<td class="none"><b>None</b><span class="cost">0 gp</span><span class="fx">${fx}</span></td>`
    : `<td><b>+${lvl}</b><span class="cost">${lvl * std} gp <em>· gold ${lvl * gold}</em></span><span class="fx">${fx}</span></td>`;

const playerCard = doc(
  "Pie Cart: player card",
  11,
  8.5,
  `
.card { padding: .42in .45in; }
.head { display: flex; gap: .28in; align-items: flex-end; border-bottom: 2.5px solid var(--line); padding-bottom: .1in; }
.brand .big { font-size: 30pt; line-height: .95; font-weight: 700; }
.field { display: flex; align-items: flex-end; gap: .08in; font-size: 9.5pt; text-transform: uppercase; letter-spacing: .07em; color: var(--muted); font-weight: 600; }
.field i { display: block; flex: 1; min-width: 1.1in; border-bottom: 1.5px solid var(--line); height: .34in; }
.field.grow { flex: 1; }
.opt { border: 1.5px solid var(--line); border-radius: .2in; padding: .03in .16in; color: var(--ink); font-size: 11pt; letter-spacing: 0; text-transform: none; font-weight: 600; }
.step { font-size: 17pt; margin: .17in 0 .08in; display: flex; align-items: center; gap: .12in; font-weight: 700; }
.num { display: inline-grid; place-items: center; width: .32in; height: .32in; border-radius: 50%; background: var(--red); color: #fff; font: 700 13pt "Segoe UI", sans-serif; }
.step em { font: 600 9.5pt "Segoe UI", sans-serif; font-style: normal; color: var(--muted); text-transform: uppercase; letter-spacing: .07em; }
.grids { display: flex; gap: .3in; }
.bake { flex: 1; table-layout: fixed; }
.bake caption { text-align: left; font-weight: 700; font-size: 10pt; text-transform: uppercase; letter-spacing: .1em; color: var(--red); padding-bottom: .04in; }
.bake th, .bake td { border: 1.5px solid var(--line); text-align: center; }
.bake thead th { background: var(--paper); font-size: 14pt; font-weight: 700; height: .5in; line-height: 1.05; }
.bake thead th small { display: block; font-size: 7.5pt; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: .08em; }
.bake .corner { width: 1.32in; font-size: 9pt; color: var(--muted); text-transform: uppercase; letter-spacing: .08em; }
.bake tbody th { background: var(--paper); text-align: left; padding-left: .1in; font-size: 12pt; font-weight: 700; }
.bake .q { display: block; font-size: 8pt; color: var(--gold); letter-spacing: .05em; }
.bake td { font-size: 21pt; font-weight: 600; height: .53in; background: #fff; }
.weekly { width: 100%; table-layout: fixed; }
.weekly th, .weekly td { border: 1.5px solid var(--line); }
.weekly th { width: 2.15in; text-align: left; background: var(--paper); padding: .05in .12in; font-size: 14pt; }
.weekly th small { display: block; font-size: 8.5pt; font-weight: 400; color: var(--muted); }
.weekly td { text-align: center; height: .74in; background: #fff; line-height: 1.15; }
.weekly td b { display: block; font-size: 17pt; }
.weekly .cost { display: block; font-size: 10pt; font-weight: 700; }
.weekly .cost em { font-style: normal; color: var(--gold); font-weight: 600; }
.weekly .fx { display: block; font-size: 9pt; color: var(--muted); }
.foot { position: absolute; left: .45in; right: .45in; bottom: .38in; display: grid; grid-template-columns: 1fr 1fr; gap: .25in; font-size: 9.5pt; }
.foot h4 { margin: 0 0 .04in; font-size: 8.5pt; text-transform: uppercase; letter-spacing: .1em; color: var(--red); }
.foot ul { margin: 0; padding-left: .16in; line-height: 1.35; }
.order { display: flex; flex-wrap: wrap; gap: .05in; }
.order span { background: var(--paper); border-radius: .14in; padding: .03in .12in; font-weight: 600; }
.order span b { color: var(--red); }
.log { width: 100%; table-layout: fixed; margin-top: .16in; }
.log th, .log td { border: 1.5px solid var(--line); }
.log thead th { background: var(--paper); font-size: 10pt; text-transform: uppercase; letter-spacing: .05em; height: .44in; line-height: 1.1; }
.log thead tr.group th { font-size: 9pt; color: var(--red); height: .3in; letter-spacing: .12em; }
.log thead th.key { background: #f3dcc9; }
.log tbody td { height: .69in; background: #fff; }
.log tbody th { background: var(--paper); font-size: 18pt; line-height: 1; }
.log tbody th small { display: block; font-size: 6.5pt; font-weight: 400; color: var(--muted); margin-top: .03in; letter-spacing: 0; }
.hint { font-size: 10pt; color: var(--muted); max-width: 3.4in; }
.tips { position: absolute; left: .45in; right: .45in; bottom: .34in; display: grid; grid-template-columns: repeat(3, 1fr); gap: .25in; font-size: 9pt; line-height: 1.35; }
.tips b { color: var(--red); }
`,
  `
<section class="page card">
  <header class="head">
    <div class="brand"><div class="kicker">Arentoria</div><div class="display big">Pie Cart</div></div>
    <div class="field grow"><span>Cart</span><i></i></div>
    <div class="field grow"><span>Where</span><i></i></div>
    <div class="field"><span>Carts</span><b class="opt">One</b><b class="opt">Two</b></div>
    <div class="field"><span>Pay this week</span><i style="min-width:.9in"></i><span>gp</span></div>
  </header>
  <h2 class="step display"><span class="num">1</span>Bake <em>circle one price · pay it now</em></h2>
  <div class="grids">${bakeTable(1)}${bakeTable(2)}</div>
  <h2 class="step display"><span class="num">2</span>Advertising and Protection <em>circle one each · this week only · pay it now</em></h2>
  <table class="weekly">
    <tr><th class="display">Advertising<small>More customers this week.</small></th>${levels.map((l) => weeklyCell(l, l ? `+${pct(board.levels.advertisingDemand[l]!)}% customers` : "normal crowd")).join("")}</tr>
    <tr><th class="display">Protection<small>Dice against this week's gang.</small></th>${levels.map((l) => weeklyCell(l, l ? `${l} d6 · ${blockOn}+ blocks` : "no dice")).join("")}</tr>
  </table>
  <div class="foot">
    <div><h4>Also at Invest</h4><ul>
      <li>After a fight: won, take ${lootGp} gp of loot; lost, you must move (no move fee)</li>
      <li>Move: ${board.moveFeeGp} gp + the new district's entry fee</li>
      <li>Second cart: ${board.secondCartGp} gp, once</li>
      <li>Rent every week: ${rents.join(", ")}</li>
      <li>Gold districts (${goldNames.join(", ")}): Advertising and Protection cost ${gold} gp a level</li>
    </ul></div>
    <div><h4>A week</h4><div class="order">
      <span><b>1</b> Invest: circle and pay</span><span><b>2</b> Street Roll: a second Strike means fight now</span><span><b>3</b> Cards</span><span><b>4</b> Payday: copy your row</span>
    </div></div>
  </div>
</section>
<section class="page card">
  <header class="head">
    <div class="brand"><div class="kicker">Arentoria</div><div class="display big">Cart Log</div></div>
    <div class="hint">At every payday the DM reads out your row. Copy it here, then use it to pick next week's numbers.</div>
    <div class="field grow"><span>Cart</span><i></i></div>
  </header>
  <table class="log">
    <colgroup><col style="width:.95in"><col><col style="width:.85in"><col style="width:1.15in"><col style="width:.68in"><col style="width:.68in"><col style="width:1in"><col style="width:1in"><col style="width:1.15in"><col style="width:1.15in"></colgroup>
    <thead>
      <tr class="group"><th rowspan="2">Week</th><th colspan="5">What you circled</th><th colspan="4">What happened</th></tr>
      <tr><th>Where</th><th>Pies</th><th>Quality</th><th>Ads</th><th>Prot</th><th>Sold</th><th>Wasted</th><th class="key">Turned away</th><th>Week ± gp</th></tr>
    </thead>
    <tbody>${weeks.map((w) => `<tr><th class="display">${w.n}<small>${w.dates}</small></th>${"<td></td>".repeat(9)}</tr>`).join("")}</tbody>
  </table>
  <div class="tips">
    <div><b>Turned away</b> means hungry customers and no pies left. Lots of them? Bake more.</div>
    <div><b>Wasted</b> means pies nobody bought. Lots of them? Bake fewer, or Advertise to sell them.</div>
    <div><b>Prot ✗</b> means a gang got through. <b>The pot:</b> ${pot}.</div>
  </div>
</section>`,
);

// ---------------------------------------------------------------------------------------------
// Street Roll cards: two half-letter cards on one landscape page.

const streetRollCard = `
<div class="kicker">Arentoria · Pie Carts</div>
<h1 class="display">Street Roll</h1>
<p class="lead">Once everyone has paid at Invest, everyone rolls a d20.</p>
<table class="roll">
  <tr class="gang"><th>Your gang range<small>${rangeText} on the map</small></th><td><b>Gang!</b> Roll your Protection dice.</td></tr>
  <tr><th>Any other 1–9</th><td>Ordinary week.</td></tr>
  <tr><th>10</th><td><b>Weevils in the flour.</b> Next week: no Fine or Exquisite.</td></tr>
  <tr><th>11</th><td><b>Short-handed.</b> Next week: no more than ${shortHandedPies} pies.</td></tr>
  <tr><th>12–16</th><td>Ordinary week. Say one line about your cart.</td></tr>
  <tr class="good"><th>17–19</th><td><b>Favor.</b> Take a Favor token.</td></tr>
  <tr class="good"><th>20</th><td><b>Talk of the town.</b> 1 Renown and a Favor.</td></tr>
</table>
<div class="box"><h3 class="display">Gang!</h3>
  <p>Roll one d6 per Protection level, plus one for each Favor you spend. Any <b>${blockText}</b> blocks them.</p>
  <p>Not blocked: hand <b>${takeGp} gp</b> to the bank (or all you have left) and put a <b>Strike</b> on your district.</p></div>
<div class="box"><h3 class="display">${board.strikesForShowdown} Strikes in one district</h3>
  <p>The gang comes for you: <b>roll initiative now.</b></p>
  <p><b>Win:</b> at the next Invest, take ${lootGp} gp of their loot from the bank and clear your Strikes. <b>Lose:</b> at the next Invest, your cart must move. No move fee, only the entry fee.</p></div>
<div class="pair">
  <div class="box"><h3 class="display">Favor</h3><p>+1 Protection die against one gang. Or give it to a teammate.</p></div>
  <div class="box"><h3 class="display">Renown</h3><p>Can't be spent. Adds 10 gp to the team's pot at the end.</p></div>
</div>`;

const streetRoll = doc(
  "Pie Cart: Street Roll cards",
  11,
  8.5,
  `
.half { position: absolute; top: 0; width: 5.5in; height: 8.5in; padding: .42in .45in; }
.half.l { left: 0; border-right: 1.2px dashed #9c8b78; }
.half.r { left: 5.5in; }
h1 { font-size: 30pt; margin: 0; line-height: 1; }
.lead { margin: .05in 0 .1in; font-size: 10.5pt; color: var(--muted); }
.roll { width: 100%; font-size: 10.5pt; }
.roll th, .roll td { border: 1.3px solid var(--line); padding: .06in .09in; vertical-align: middle; }
.roll th { width: 1.35in; text-align: left; background: var(--paper); font-size: 11pt; }
.roll th small { display: block; font-size: 7.5pt; font-weight: 400; color: var(--muted); }
.roll tr.gang th, .roll tr.gang td { background: var(--t3); }
.roll tr.gang b { color: var(--d3); }
.roll tr.good th, .roll tr.good td { background: #fbf3df; }
.box { border: 1.3px solid var(--line); border-radius: .1in; padding: .06in .12in; margin-top: .09in; font-size: 10pt; line-height: 1.3; }
.box h3 { margin: 0 0 .02in; font-size: 13pt; color: var(--red); }
.box p { margin: .03in 0; }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: .12in; }
`,
  `<section class="page"><div class="half l">${streetRollCard}</div><div class="half r">${streetRollCard}</div></section>`,
);

// ---------------------------------------------------------------------------------------------
// Tokens: cut out, or use poker chips.

const ICON = {
  strike: `<g stroke="#fff" stroke-width="3.2" stroke-linecap="round"><line x1="11" y1="11" x2="29" y2="29"/><line x1="29" y1="11" x2="11" y2="29"/><line x1="23" y1="31" x2="31" y2="23"/><line x1="17" y1="31" x2="9" y2="23"/></g>`,
  favor: `<path fill="#fff" d="M20 6l4.1 8.6 9.4 1.2-6.9 6.5 1.8 9.3L20 27l-8.4 4.6 1.8-9.3-6.9-6.5 9.4-1.2z"/>`,
  renown: `<path fill="#fff" d="M8 29V13l6.5 7L20 9l5.5 11L32 13v16z"/><rect x="8" y="30.5" width="24" height="3" fill="#fff"/>`,
  cart: `<g fill="#fff"><path d="M6 13h22l-2 4H8z"/><rect x="8" y="17" width="18" height="9" rx="1"/><circle cx="12" cy="29" r="3.2"/><circle cx="23" cy="29" r="3.2"/></g><path d="M26 19l7-5" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>`,
  week: `<g stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round"><circle cx="20" cy="20" r="6.5"/><path d="M20 6v4M20 30v4M6 20h4M30 20h4M10 10l3 3M27 27l3 3M30 10l-3 3M13 27l-3 3"/></g>`,
};
const token = (icon: keyof typeof ICON, label: string, color: string) =>
  `<div class="tok" style="background:${color}"><svg viewBox="0 0 40 40">${ICON[icon]}</svg><span>${label}</span></div>`;
const PLAYER_COLORS = [
  ["#c0392b", "Red"],
  ["#2980b9", "Blue"],
  ["#27ae60", "Green"],
] as const;

const tokens = doc(
  "Pie Cart: tokens",
  8.5,
  11,
  `
.sheet { padding: .5in .55in; }
h1 { font-size: 24pt; margin: 0; }
.lead { margin: .04in 0 .1in; font-size: 10pt; color: var(--muted); }
h2 { font-size: 12pt; margin: .14in 0 .06in; color: var(--red); }
h2 small { font: 400 9pt "Segoe UI", sans-serif; color: var(--muted); margin-left: .08in; }
.row { display: flex; flex-wrap: wrap; gap: .12in; }
.tok { width: .88in; height: .88in; border-radius: 50%; display: flex; flex-direction: column; align-items: center; justify-content: center; border: 2px solid rgba(0,0,0,.35); outline: 1px dashed #9c8b78; outline-offset: .04in; }
.tok svg { width: .5in; height: .5in; }
.tok span { color: #fff; font-size: 6.5pt; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; margin-top: -.02in; }
`,
  `<section class="page sheet">
  <div class="kicker">Arentoria · Pie Carts</div>
  <h1 class="display">Tokens</h1>
  <p class="lead">Print on cardstock and cut along the dashed circles. Poker chips work just as well: red for Strikes, gold for Favors, purple for Renown.</p>
  <h2 class="display">Strikes <small>on the map, beside your cart. ${board.strikesForShowdown} in one district bring a fight.</small></h2>
  <div class="row">${token("strike", "Strike", "#a3261b").repeat(14)}</div>
  <h2 class="display">Favors <small>an extra Protection die, or a gift to a teammate</small></h2>
  <div class="row">${token("favor", "Favor", "#b8801c").repeat(14)}</div>
  <h2 class="display">Renown <small>10 gp in the team's pot at the end</small></h2>
  <div class="row">${token("renown", "Renown", "#6b3f8f").repeat(7)}</div>
  <h2 class="display">Carts and the week marker <small>a second cart sits in the same district</small></h2>
  <div class="row">${PLAYER_COLORS.map(([c, n]) => token("cart", n, c).repeat(2)).join("")}${token("week", "Week", "#2a1d14")}</div>
</section>`,
);

// ---------------------------------------------------------------------------------------------
// The map: a 22 × 17 in poster. Stylized, not geographic: safe streets at the top, rough at the bottom.

const pips = (n: number) => [1, 2, 3].map((i) => `<i class="${i <= n ? "on" : ""}"></i>`).join("");
const tile = (id: string) => {
  const d = board.districts[id]!;
  const danger = Math.min(3, Math.max(1, d.danger));
  return `<div class="tile d${danger}${d.gold ? " gold" : ""}">
    <div class="thead"><h2 class="display">${nameOf(id)}</h2><span class="trade">${d.outlet === "delivery" ? "Delivery rounds" : "Street carts"}</span></div>
    ${d.gold ? `<div class="ribbon">Gold district</div>` : ""}
    <p class="tag">${d.tagline}</p>
    <div class="stats">
      <div class="gangb"><small>Gang</small><b>1–${gangRange(board, id)}</b></div>
      <div class="pips"><div><small>Crowd</small><span>${pips(d.crowd)}</span></div><div><small>Wealth</small><span>${pips(d.wealth)}</span></div></div>
    </div>
    <div class="fees">
      <div><small>Entry</small><b>${d.entryGp} gp</b></div>
      <div><small>Rent / week</small><b>${d.rentGp ? `${d.rentGp} gp` : "none"}</b></div>
      <div><small>Ads & Prot</small><b>${levelCostGp(board, id)} gp</b><small>a level</small></div>
    </div>
    <div class="spot">Carts and Strikes</div>
  </div>`;
};

const rows: { label: string; danger: number; ids: string[] }[] = [1, 2, 3].map((danger) => ({
  label: danger === 1 ? "Safe streets" : danger === 2 ? "Busy streets" : "Rough streets",
  danger,
  ids: districts.filter((d) => Math.min(3, Math.max(1, d.danger)) === danger).map((d) => d.id),
}));
const cells: string[] = [];
for (const r of rows) {
  cells.push(`<div class="band d${r.danger}"><span>${r.label} · gang ${rangeText.split(" · ")[r.danger - 1] ?? ""}</span></div>`);
  const ids = [...r.ids];
  for (let i = 0; i < 3; i++) {
    const id = ids[i];
    if (id) cells.push(tile(id));
    else if (r.danger === 3 && i === ids.length) cells.push(weekTile());
    else cells.push(`<div></div>`);
  }
}

function weekTile() {
  const boxes = weeks.map((w) => `<div class="wk${w.festivals.length ? " fest" : ""}"><b class="display">${w.n}</b><small>${w.dates}</small>${w.festivals.length ? "<em>★</em>" : ""}</div>`).join("");
  const fests = weeks.flatMap((w) => w.festivals.map((f) => `<li><b>Week ${w.n}:</b> ${f.name}, ${f.where} (+${f.pct}% on ${f.day})</li>`)).join("");
  return `<div class="tile weeks"><div class="thead"><h2 class="display">The Weeks</h2><span class="trade">940 CY</span></div>
    <div class="wkgrid">${boxes}</div>
    ${fests ? `<div class="fests"><h4>★ Festivals bring more customers</h4><ul>${fests}</ul></div>` : ""}
  </div>`;
}

const map = doc(
  "Pie Cart: map",
  22,
  17,
  `
.map { padding: .5in .55in; background: #fffdf8; }
.frame { position: absolute; inset: .22in; border: 3px double var(--line); border-radius: .1in; pointer-events: none; }
.mhead { display: flex; align-items: flex-end; justify-content: space-between; border-bottom: 3px solid var(--line); padding-bottom: .12in; height: 1.45in; }
.mhead h1 { font-size: 58pt; margin: 0; line-height: .95; font-weight: 700; letter-spacing: .01em; }
.mhead .sub { font-size: 15pt; color: var(--muted); margin-top: .06in; }
.mhead .kicker { font-size: 12pt; }
.legend { display: flex; gap: .35in; font-size: 11.5pt; color: var(--muted); align-items: flex-end; max-width: 11.5in; }
.legend > div { max-width: 3.4in; line-height: 1.3; }
.legend .with { display: flex; align-items: center; gap: .12in; max-width: 3.6in; }
.legend b { color: var(--ink); }
.legend .gangb { flex: none; padding: .04in .12in; }
.legend .gangb b { font-size: 20pt; }
.mbody { display: grid; grid-template-columns: 14.55in 1fr; gap: .4in; margin-top: .25in; height: 14.1in; }
.board { display: grid; grid-template-columns: .5in repeat(3, 1fr); grid-template-rows: repeat(3, 1fr); gap: .2in; }
.band { border-radius: .08in; display: flex; align-items: center; justify-content: center; }
.band span { writing-mode: vertical-rl; transform: rotate(180deg); font-size: 13pt; font-weight: 700; letter-spacing: .16em; text-transform: uppercase; color: #fff; }
.band.d1 { background: var(--d1); } .band.d2 { background: var(--d2); } .band.d3 { background: var(--d3); }
.tile { position: relative; border: 2px solid var(--line); border-radius: .12in; padding: .16in .2in; display: flex; flex-direction: column; background: #fff; }
.tile.d1 { background: var(--t1); } .tile.d2 { background: var(--t2); } .tile.d3 { background: var(--t3); }
.tile.gold { border: 4px double var(--gold); }
.thead { display: flex; align-items: baseline; justify-content: space-between; gap: .1in; }
.thead h2 { margin: 0; font-size: 27pt; line-height: 1; font-weight: 700; }
.trade { font-size: 9pt; text-transform: uppercase; letter-spacing: .1em; color: var(--muted); font-weight: 700; white-space: nowrap; }
.ribbon { position: absolute; top: -.13in; right: .25in; background: var(--gold); color: #fff; font-size: 8.5pt; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; padding: .03in .12in; border-radius: .05in; }
.tag { margin: .06in 0 .1in; font-size: 11pt; font-style: italic; color: var(--muted); line-height: 1.25; min-height: .55in; }
.stats { display: flex; align-items: center; gap: .22in; }
.gangb { display: flex; flex-direction: column; align-items: center; justify-content: center; color: #fff; border-radius: .1in; padding: .05in .16in; line-height: 1; }
.d1 .gangb, .gangb.d1 { background: var(--d1); } .d2 .gangb, .gangb.d2 { background: var(--d2); } .d3 .gangb, .gangb.d3 { background: var(--d3); }
.gangb small { font-size: 8.5pt; letter-spacing: .16em; text-transform: uppercase; font-weight: 700; }
.gangb b { font-size: 27pt; }
.pips { display: grid; gap: .05in; }
.pips > div { display: flex; align-items: center; gap: .1in; }
.pips small { width: .65in; font-size: 9pt; text-transform: uppercase; letter-spacing: .1em; color: var(--muted); font-weight: 700; }
.pips i { display: inline-block; width: .19in; height: .19in; border-radius: 50%; border: 2px solid var(--line); margin-right: .05in; vertical-align: middle; }
.pips i.on { background: var(--line); }
.fees { display: grid; grid-template-columns: repeat(3, 1fr); gap: .08in; margin-top: .14in; }
.fees > div { background: rgba(255,255,255,.75); border: 1.3px solid var(--soft); border-radius: .07in; padding: .05in .08in; line-height: 1.1; }
.fees small { display: block; font-size: 8pt; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); font-weight: 700; }
.fees b { font-size: 16pt; }
.fees b + small { display: inline; margin-left: .04in; text-transform: none; letter-spacing: 0; font-weight: 400; }
.spot { flex: 1; margin-top: .14in; border: 2px dashed var(--soft); border-radius: .1in; display: flex; align-items: flex-end; justify-content: center; padding-bottom: .06in; font-size: 8.5pt; text-transform: uppercase; letter-spacing: .16em; color: var(--soft); font-weight: 700; }
.tile.weeks { background: #fff; }
.wkgrid { display: grid; grid-template-columns: repeat(4, 1fr); gap: .1in; margin-top: .14in; }
.wk { position: relative; border: 1.6px solid var(--line); border-radius: .08in; height: 1.15in; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; background: var(--paper); }
.wk b { font-size: 30pt; line-height: 1; }
.wk small { font-size: 7.5pt; color: var(--muted); line-height: 1.15; margin-top: .04in; padding: 0 .04in; }
.wk em { position: absolute; top: .03in; right: .07in; font-style: normal; color: var(--gold); font-size: 13pt; }
.wk.fest { border-color: var(--gold); border-width: 2.4px; }
.fests { margin-top: .12in; font-size: 9.5pt; line-height: 1.3; }
.fests h4 { margin: 0 0 .03in; font-size: 9pt; text-transform: uppercase; letter-spacing: .1em; color: var(--gold); }
.fests ul { margin: 0; padding-left: .16in; }
.rules { display: flex; flex-direction: column; justify-content: space-between; font-size: 14pt; line-height: 1.3; }
.panel { border: 2px solid var(--line); border-radius: .12in; padding: .12in .18in; background: #fff; }
.panel h3 { margin: 0 0 .05in; font-size: 20pt; color: var(--red); }
.panel ol, .panel ul { margin: 0; padding-left: .24in; }
.panel li { margin: .02in 0; }
.panel table { width: 100%; font-size: 12.5pt; }
.panel td, .panel th { border: 1.3px solid var(--line); padding: .035in .07in; text-align: left; vertical-align: top; }
.panel th { background: var(--paper); white-space: nowrap; }
.panel tr.gang td, .panel tr.gang th { background: var(--t3); }
.panel tr.good td, .panel tr.good th { background: #fbf3df; }
.panel .c { text-align: center; }
`,
  `<section class="page map">
  <div class="frame"></div>
  <header class="mhead">
    <div><div class="kicker">The city of Arentoria · ${board.weeks} weeks · 940 CY</div><h1 class="display">The Pie Carts</h1><div class="sub">Three carts. One pot. Bake right, sell out, and stay out of the gangs' way.</div></div>
    <div class="legend">
      <div class="with"><span class="gangb d2"><b>1–6</b></span><span><b>Gang range.</b> A Street Roll this low brings a gang.</span></div>
      <div><b>Crowd</b> ●●○ more people walking by.<br><b>Wealth</b> ●●○ deeper purses: they pay more for good pies.</div>
      <div><b>Gold districts</b> (${goldNames.join(", ")}): Advertising and Protection cost ${gold} gp a level, and rent is due every week.</div>
    </div>
  </header>
  <div class="mbody">
    <div class="board">${cells.join("")}</div>
    <aside class="rules">
      <div class="panel"><h3 class="display">A week</h3><ol>
        <li><b>Invest:</b> circle pies, quality, Advertising and Protection. Pay it all now. Settle last week's fight: take the loot, or move.</li>
        <li><b>Street Roll:</b> everyone rolls a d20. A second Strike? Fight right now.</li>
        <li><b>Cards:</b> the DM reads offers. For trouble, pay the coins or roll a d20 against the DC.</li>
        <li><b>Payday:</b> collect your takings and copy your row into your log.</li>
      </ol></div>
      <div class="panel"><h3 class="display">Street Roll (d20)</h3><table>
        <tr class="gang"><th>Gang range</th><td><b>Gang!</b> Roll your Protection dice.</td></tr>
        <tr><th>Other 1–9</th><td>Ordinary week.</td></tr>
        <tr><th>10</th><td>Weevils: next week, no Fine or Exquisite.</td></tr>
        <tr><th>11</th><td>Short-handed: next week, at most ${shortHandedPies} pies.</td></tr>
        <tr><th>12–16</th><td>Ordinary. Say one line about your cart.</td></tr>
        <tr class="good"><th>17–19</th><td>Take a Favor.</td></tr>
        <tr class="good"><th>20</th><td>1 Renown and a Favor.</td></tr>
      </table></div>
      <div class="panel"><h3 class="display">Gangs and Strikes</h3><ul>
        <li>Roll one d6 per Protection level (+1 per Favor spent). Any <b>${blockText}</b> blocks.</li>
        <li>Not blocked: pay <b>${takeGp} gp</b> and put a <b>Strike</b> by your cart.</li>
        <li><b>${board.strikesForShowdown} Strikes</b> in one district: roll initiative right away. At the next Invest, <b>win:</b> take ${lootGp} gp loot, Strikes cleared; <b>lose:</b> move, with no move fee.</li>
        <li>A fight in week ${board.weeks}: the loot goes straight into the pot.</li>
      </ul></div>
      <div class="panel"><h3 class="display">Advertising and Protection</h3><table>
        <tr><th>Level</th><th>Advertising</th><th>Protection</th><th class="c">Cost</th></tr>
        ${levels
          .filter((l) => l > 0)
          .map((l) => `<tr><th class="c">+${l}</th><td>+${pct(board.levels.advertisingDemand[l]!)}% customers</td><td>${l} d6</td><td class="c">${l * std} gp <small>(gold ${l * gold})</small></td></tr>`)
          .join("")}
      </table><p style="margin:.06in 0 0;font-size:10.5pt">This week only. Advertising pays when you can bake for the extra crowd.</p></div>
      <div class="panel"><h3 class="display">Money</h3><ul>
        <li>Start with <b>${board.startingBankGp} gp</b>; pay your district's entry fee.</li>
        <li>Move: ${board.moveFeeGp} gp + entry fee. Second cart: ${board.secondCartGp} gp, once.</li>
        <li>Can't afford a bake at payday? Guild loan: <b>${board.loan.amountGp} gp</b> now, ${board.loan.repayGp} gp back at the end. Once.</li>
      </ul></div>
      <div class="panel"><h3 class="display">The pot</h3><p style="margin:0">After week ${board.weeks}: ${pot}. A loss pays nothing.</p></div>
    </aside>
  </div>
</section>`,
);

// ---------------------------------------------------------------------------------------------

const EDGE = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe"].find((p) => existsSync(p));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Edge hands printing to a background process and returns at once: wait for the file to settle. */
async function printPdf(name: string, src: string) {
  const pdf = join(OUT, `${name}.pdf`);
  try {
    rmSync(pdf, { force: true });
  } catch {
    return console.log(`  ${name}.pdf is open in another program: close it and run this again`);
  }
  execFileSync(
    EDGE!,
    ["--headless=new", "--disable-gpu", "--no-pdf-header-footer", "--no-first-run", `--user-data-dir=${join(tmpdir(), `arentoria-print-edge-${name}`)}`, `--print-to-pdf=${pdf}`, pathToFileURL(src).href],
    { stdio: "ignore", timeout: 60_000 },
  );
  let last = -1;
  for (let i = 0; i < 120; i++) {
    await sleep(250);
    const size = existsSync(pdf) ? statSync(pdf).size : -1;
    if (size > 0 && size === last) return console.log(`  ${name}.pdf`);
    last = size;
  }
  console.log(`  ${name}.pdf did not appear: open ${name}.html in a browser and print it with no margins`);
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const files: [string, string][] = [
    ["player-card", playerCard],
    ["street-roll", streetRoll],
    ["tokens", tokens],
    ["map", map],
  ];
  console.log(`Writing the print kit to ${OUT}`);
  for (const [name, html] of files) {
    const src = join(OUT, `${name}.html`);
    writeFileSync(src, html, "utf8");
    if (EDGE) await printPdf(name, src);
    else console.log(`  ${name}.html (no Edge found: open it in a browser and print with no margins)`);
  }
}

void main();
