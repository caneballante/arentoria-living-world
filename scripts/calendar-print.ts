/**
 * A printable Calendar of Arentor for running the campaign, written from the canon calendar
 * in src/world/calendar.ts (the DM's calendar, adopted 23 Nov 2026):
 *
 *   docs/print/calendar-<year>.pdf   Letter, landscape: the year at a glance, one page per month
 *                                    with room to write in each day, and the festivals.
 *
 *   npm run calendar:print                  (the campaign's year)
 *   npm run calendar:print -- --year 941
 *
 * Only the calendar itself goes on the page: dates, weekdays, seasons and observances. How a
 * festival changes trade is a provisional simulation number, so it's left off. Anything not
 * canon would be labelled "proposed".
 */
import { resolve } from "node:path";
import { dateFromDay, dayFromDate, daysInYear, type CalendarDate, type FestivalConfig } from "../src/engine/calendar";
import { arentoria as world, DEFAULT_START } from "../src/world";
import { writePrintable } from "./print-pdf";

const args = process.argv.slice(2);
const year = Number(args[args.indexOf("--year") + 1]) || DEFAULT_START.year;
const cal = world.calendar;
const OUT = resolve("docs/print");
const era = cal.eraSuffix;

const SEASON: Record<string, { label: string; color: string; tint: string }> = {
  winter: { label: "Winter", color: "#4f6f8f", tint: "#edf2f7" },
  spring: { label: "Spring", color: "#4a7a33", tint: "#eff5ea" },
  summer: { label: "Summer", color: "#b07c0c", tint: "#fbf4e0" },
  autumn: { label: "Autumn", color: "#a4471c", tint: "#f9ece4" },
};
const KIND: Record<string, { label: string; color: string }> = {
  holiday: { label: "Public holiday", color: "#b8611b" },
  market: { label: "Market or fair", color: "#1f6f78" },
  evening: { label: "Evening event", color: "#2f3f73" },
  religious: { label: "Religious observance", color: "#6b3f8f" },
};
const kindOf = (f: FestivalConfig) => KIND[f.kind ?? "holiday"] ?? KIND.holiday!;
const notCanon = (f: FestivalConfig) => (f.provenance.status === "canon" ? "" : ` (${f.provenance.status})`);

// Every day of the year, grouped into months and intercalary days.
const first = dayFromDate(cal, year, 1, 1);
const days: CalendarDate[] = Array.from({ length: daysInYear(cal) }, (_, i) => dateFromDay(cal, first + i));
const months = cal.months.map((m, i) => ({ ...m, n: i + 1, days: days.filter((d) => d.month === i + 1) }));
const intercalary = cal.intercalary.map((ic) => ({ ...ic, day: days.find((d) => d.intercalary === ic.name)! }));

const isStart = (d: CalendarDate) => d.year === DEFAULT_START.year && d.month === DEFAULT_START.month && d.dayOfMonth === DEFAULT_START.day;
const START_LABEL = `${DEFAULT_START.day} ${cal.months[DEFAULT_START.month - 1]!.name} ${DEFAULT_START.year} ${era}`;

/** "First Light, day 2 of 3" style label for a festival on one day. */
const dayOf = (f: FestivalConfig, d: CalendarDate) => (f.durationDays > 1 && f.month !== null ? `day ${d.dayOfMonth - f.day + 1} of ${f.durationDays}` : "");
const span = (f: FestivalConfig) => {
  if (f.month === null) return f.intercalary ?? "";
  const m = cal.months[f.month - 1]!.name;
  return f.durationDays > 1 ? `${f.day}–${f.day + f.durationDays - 1} ${m}` : `${f.day} ${m}`;
};
const sorted = [...cal.festivals].sort((a, b) => (a.month ?? 99) - (b.month ?? 99) || a.day - b.day);

/** Weekday rows for a month: blanks before day 1 if a month ever starts mid-week. */
function weeksOf(ds: CalendarDate[]): (CalendarDate | null)[][] {
  const lead = Math.max(0, ds[0]?.weekday ?? 0);
  const cells: (CalendarDate | null)[] = [...Array<null>(lead).fill(null), ...ds];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

// ---------------------------------------------------------------------------------------------

const css = `
@page { size: 11in 8.5in; margin: 0; }
* { box-sizing: border-box; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
html, body { margin: 0; padding: 0; }
body { font-family: "Segoe UI", system-ui, sans-serif; color: #2a1d14; }
.page { width: 11in; height: 8.5in; position: relative; overflow: hidden; padding: .4in .45in; break-after: page; }
.page:last-child { break-after: auto; }
.display { font-family: "Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif; }
.kicker { font-size: 9pt; letter-spacing: .16em; text-transform: uppercase; color: #9a2f1c; font-weight: 600; }
.muted { color: #6d5d4e; }
table { border-collapse: collapse; }
.tag { display: inline-block; color: #fff; font-size: 8pt; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; padding: .03in .12in; border-radius: .05in; }

/* Month pages */
.mhead { display: flex; align-items: flex-end; justify-content: space-between; border-bottom: 2.5px solid #3a2a1e; padding-bottom: .08in; }
.mhead h1 { font-size: 40pt; margin: 0; line-height: .95; font-weight: 700; }
.mhead .char { font-size: 11pt; font-style: italic; margin-top: .03in; }
.mhead .right { text-align: right; display: grid; gap: .06in; justify-items: end; }
.strip { display: flex; gap: .03in; }
.strip i { display: block; width: .2in; height: .2in; border-radius: .03in; font: 700 6.5pt "Segoe UI", sans-serif; color: #fff; text-align: center; line-height: .2in; font-style: normal; opacity: .35; }
.strip i.on { opacity: 1; outline: 1.5px solid #2a1d14; outline-offset: 1px; }
.grid { width: 100%; table-layout: fixed; margin-top: .12in; }
.grid th { font-size: 9.5pt; text-transform: uppercase; letter-spacing: .08em; padding: .04in 0; border-bottom: 1.5px solid #3a2a1e; }
.grid th small { display: block; font-size: 7pt; letter-spacing: .06em; color: #6d5d4e; font-weight: 600; text-transform: none; }
.grid td { border: 1.2px solid #8d7a66; height: 1.44in; vertical-align: top; padding: .05in .06in; position: relative; }
.grid.short td { height: 1.34in; }
.grid td.market { background: #fbf8f1; } .grid td.rest { background: #f6f2ea; }
.grid td.empty { background: repeating-linear-gradient(45deg, #fff, #fff 6px, #f3eee6 6px, #f3eee6 8px); }
.cell { display: flex; flex-direction: column; height: 100%; }
.num { font: 700 17pt "Palatino Linotype", Georgia, serif; line-height: 1; }
.start { margin-top: .03in; font-size: 7pt; font-weight: 700; color: #9a2f1c; text-transform: uppercase; letter-spacing: .06em; }
.fests { margin-top: auto; display: grid; gap: .03in; }
.fest { border-radius: .04in; padding: .02in .05in; font-size: 7.5pt; line-height: 1.15; }
.fest b { display: block; font-size: 8pt; }
.fest.citywide { background: var(--k); color: #fff; }
.fest.district { border-left: 3.5px solid var(--k); background: #fff; box-shadow: inset 0 0 0 1px #e4d9c8; }
.mfoot { position: absolute; left: .45in; right: .45in; bottom: .3in; display: flex; justify-content: space-between; align-items: center; font-size: 8pt; gap: .2in; }
.legend { display: flex; gap: .16in; align-items: center; flex-wrap: wrap; }
.legend span { display: inline-flex; align-items: center; gap: .05in; }
.sw { display: inline-block; width: .16in; height: .12in; border-radius: .02in; }
.sw.ring { background: #fff !important; box-shadow: inset 3px 0 0 var(--k), inset 0 0 0 1px #d8ccb9; }
.council { margin-top: .1in; border: 1.5px dashed #4f6f8f; border-radius: .08in; padding: .06in .12in; font-size: 9.5pt; background: #edf2f7; }

/* Year at a glance */
.ghead { display: flex; align-items: flex-end; justify-content: space-between; border-bottom: 2.5px solid #3a2a1e; padding-bottom: .08in; }
.ghead h1 { font-size: 34pt; margin: 0; line-height: 1; font-weight: 700; }
.ghead p { margin: .03in 0 0; font-size: 10.5pt; }
.tiles { display: grid; grid-template-columns: repeat(5, 1fr); grid-template-rows: repeat(3, 1fr); gap: .12in; margin-top: .14in; height: 6.75in; }
.tile { border: 1.3px solid #8d7a66; border-radius: .08in; overflow: hidden; display: flex; flex-direction: column; background: #fff; }
.tile .band { color: #fff; padding: .04in .08in; display: flex; justify-content: space-between; align-items: baseline; }
.tile .band b { font: 700 12.5pt "Palatino Linotype", Georgia, serif; }
.tile .band small { font-size: 6.5pt; letter-spacing: .12em; text-transform: uppercase; font-weight: 700; }
.mini { width: calc(100% - .16in); margin: .05in .08in 0; table-layout: fixed; }
.mini th { font-size: 5.5pt; color: #6d5d4e; font-weight: 700; padding-bottom: .01in; }
.mini td { text-align: center; font-size: 7.5pt; height: .2in; border: .6px solid #e4d9c8; position: relative; }
.mini td.f { color: #fff; font-weight: 700; }
.mini td.fd { box-shadow: inset 0 0 0 2px var(--k); font-weight: 700; }
.mini td.s { background: #f6dcd4; color: #9a2f1c; font-weight: 700; box-shadow: inset 0 0 0 1px #9a2f1c; }
.flist { margin: .05in .08in .05in; font-size: 6.8pt; line-height: 1.25; }
.flist div { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.flist i { display: inline-block; width: .07in; height: .07in; border-radius: 50%; margin-right: .03in; }
.tile.note { padding: .08in .1in; font-size: 8pt; line-height: 1.3; }
.tile.note h3 { margin: 0 0 .03in; font: 700 11pt "Palatino Linotype", Georgia, serif; }
.tile.note .row { display: flex; align-items: center; gap: .05in; margin: .02in 0; }

/* Festivals */
.flist-page .ghead h1 { font-size: 28pt; }
.flist-page table { width: 100%; margin-top: .1in; font-size: 8.2pt; table-layout: fixed; }
.flist-page th { text-align: left; font-size: 7.5pt; text-transform: uppercase; letter-spacing: .08em; color: #6d5d4e; border-bottom: 1.5px solid #3a2a1e; padding: .03in .06in; }
.flist-page td { border-bottom: .8px solid #e4d9c8; padding: .025in .06in; vertical-align: top; line-height: 1.2; }
.flist-page td.when { white-space: nowrap; font-weight: 700; }
.flist-page td.name { white-space: nowrap; }
.flist-page td.name b { font-family: "Palatino Linotype", Georgia, serif; font-size: 9.5pt; }
.flist-page .chip { display: inline-block; width: .1in; height: .1in; border-radius: 50%; margin-right: .05in; vertical-align: middle; }
`;

const seasonOf = (s: string) => SEASON[s] ?? SEASON.winter!;
const legend = `<div class="legend">
  ${Object.values(KIND).map((k) => `<span><i class="sw" style="background:${k.color}"></i>${k.label}</span>`).join("")}
  <span><i class="sw" style="background:#7a6a5a"></i>Citywide (filled)</span>
  <span><i class="sw ring" style="--k:#7a6a5a"></i>District or smaller church</span>
</div>`;

function monthPage(m: (typeof months)[number]) {
  const season = seasonOf(m.season);
  const strip = months.map((x) => `<i class="${x.n === m.n ? "on" : ""}" style="background:${seasonOf(x.season).color}">${x.n}</i>`).join("");
  const head = cal.weekdayNames
    .map((w, i) => `<th>${w}${cal.marketDays.includes(i) ? "<small>market day</small>" : i === cal.restDay ? "<small>rest day</small>" : "<small>&nbsp;</small>"}</th>`)
    .join("");
  const rows = weeksOf(m.days)
    .map(
      (week) =>
        `<tr>${week
          .map((d) => {
            if (!d) return `<td class="empty"></td>`;
            const cls = d.isMarketDay ? "market" : d.isRestDay ? "rest" : "";
            const fests = d.festivals
              .map((f) => {
                const sub = [f.area, dayOf(f, d)].filter(Boolean).join(" · ");
                return `<div class="fest ${f.scale ?? "district"}" style="--k:${kindOf(f).color}"><b>${f.name}${notCanon(f)}</b>${sub}</div>`;
              })
              .join("");
            return `<td class="${cls}"><div class="cell"><div class="num">${d.dayOfMonth}</div>${isStart(d) ? `<div class="start">◆ Campaign date</div>` : ""}<div class="fests">${fests}</div></div></td>`;
          })
          .join("")}</tr>`,
    )
    .join("");
  const after = intercalary.filter((ic) => ic.afterMonth === m.n);
  const council = after
    .map((ic) => {
      const f = ic.day.festivals[0];
      return `<div class="council"><b>Then ${ic.name}</b>, outside the week (no weekday). ${f ? `${f.description}${f.area ? ` <span class="muted">${f.area}.</span>` : ""}` : ""}</div>`;
    })
    .join("");
  return `<section class="page">
    <header class="mhead">
      <div><div class="kicker">Calendar of Arentor · ${year} ${era} · Month ${m.n} of ${months.length}</div><h1 class="display">${m.name}</h1><div class="char muted">${m.character ?? ""}</div></div>
      <div class="right"><span class="tag" style="background:${season.color}">${season.label}</span><div class="strip">${strip}</div></div>
    </header>
    <table class="grid${after.length ? " short" : ""}"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>
    ${council}
    <footer class="mfoot">${legend}<span class="muted">◆ Campaign date: ${START_LABEL}</span></footer>
  </section>`;
}

function glanceTile(m: (typeof months)[number]) {
  const season = seasonOf(m.season);
  const head = cal.weekdayNames.map((w) => `<th>${w.slice(0, 2)}</th>`).join("");
  const rows = weeksOf(m.days)
    .map(
      (week) =>
        `<tr>${week
          .map((d) => {
            if (!d) return `<td></td>`;
            const f = d.festivals[0];
            const cls = [f ? (f.scale === "citywide" ? "f" : "fd") : "", isStart(d) ? "s" : ""].filter(Boolean).join(" ");
            const style = f ? (f.scale === "citywide" ? `background:${kindOf(f).color}` : `--k:${kindOf(f).color}`) : "";
            return `<td class="${cls}" style="${style}">${d.dayOfMonth}</td>`;
          })
          .join("")}</tr>`,
    )
    .join("");
  const list = sorted
    .filter((f) => f.month === m.n)
    .map((f) => `<div><i style="background:${kindOf(f).color}"></i><b>${f.durationDays > 1 ? `${f.day}–${f.day + f.durationDays - 1}` : f.day}</b> ${f.name}${notCanon(f)}</div>`)
    .join("");
  return `<div class="tile"><div class="band" style="background:${season.color}"><b>${m.n} · ${m.name}</b><small>${season.label}</small></div>
    <table class="mini"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>
    <div class="flist">${list}</div></div>`;
}

const glance = `<section class="page">
  <header class="ghead">
    <div><div class="kicker">${cal.label}</div><h1 class="display">The Year ${year} ${era}</h1>
      <p class="muted">${months.length} months of ${months[0]!.days.length} days, then ${intercalary.map((i) => i.name).join(", ")}. Weeks run ${cal.weekdayNames[0]} to ${cal.weekdayNames.at(-1)}; every month starts on ${cal.weekdayNames[months[0]!.days[0]!.weekday]}.</p></div>
    <div class="legend" style="font-size:8pt;max-width:4.6in;justify-content:flex-end">${Object.values(SEASON)
      .map((s) => `<span><i class="sw" style="background:${s.color}"></i>${s.label}</span>`)
      .join("")}</div>
  </header>
  <div class="tiles">
    ${months.map(glanceTile).join("")}
    ${intercalary
      .map((ic) => {
        const f = ic.day.festivals[0];
        return `<div class="tile note" style="background:${seasonOf(ic.season).tint}"><h3>${ic.name}</h3><div>After ${cal.months[ic.afterMonth - 1]!.name} 28, before ${cal.months[ic.afterMonth % cal.months.length]!.name} 1. Outside the week: it has no weekday.</div>${f ? `<div style="margin-top:.04in">${f.description}${f.area ? ` <span class="muted">(${f.area})</span>` : ""}</div>` : ""}</div>`;
      })
      .join("")}
    <div class="tile note"><h3>Key</h3>
      ${Object.values(KIND).map((k) => `<div class="row"><i class="sw" style="background:${k.color}"></i>${k.label}</div>`).join("")}
      <div class="row"><i class="sw" style="background:#7a6a5a"></i>Filled: citywide</div>
      <div class="row"><i class="sw ring" style="--k:#7a6a5a"></i>Ringed: district</div>
      <div class="row"><i class="sw" style="background:#f6dcd4;box-shadow:inset 0 0 0 1px #9a2f1c"></i>Campaign date</div>
      <div class="row muted">${cal.weekdayNames[cal.marketDays[0]!]} is market day, ${cal.weekdayNames[cal.restDay]} the rest day.</div>
    </div>
  </div>
</section>`;

const festivalPage = `<section class="page flist-page">
  <header class="ghead"><div><div class="kicker">${cal.label} · ${year} ${era}</div><h1 class="display">Festivals and Observances</h1></div>
    <div class="muted" style="font-size:8.5pt;max-width:4.2in;text-align:right">${cal.provenance.status === "canon" ? `Canon: ${cal.provenance.source}.` : ""}</div></header>
  <table>
    <colgroup><col style="width:1.2in"><col style="width:1.85in"><col style="width:1.05in"><col style="width:1.55in"><col style="width:1.45in"><col></colgroup>
    <thead><tr><th>When</th><th>Observance</th><th>Kind</th><th>Held by</th><th>Where</th><th>What happens</th></tr></thead>
    <tbody>${sorted
      .map(
        (f) =>
          `<tr><td class="when">${span(f)}</td><td class="name"><span class="chip" style="background:${kindOf(f).color}"></span><b>${f.name}</b>${notCanon(f)}</td><td>${f.scale === "citywide" ? "Citywide " : ""}${(f.kind ?? "holiday").replace(/^./, (c) => (f.scale === "citywide" ? c : c.toUpperCase()))}</td><td>${f.sponsor ?? ""}</td><td>${f.area ?? ""}</td><td>${f.description}</td></tr>`,
      )
      .join("")}</tbody>
  </table>
</section>`;

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Calendar of Arentor, ${year} ${era}</title><style>${css}</style></head><body>${glance}${months.map(monthPage).join("")}${festivalPage}</body></html>`;

console.log(`Writing the calendar to ${OUT}`);
void writePrintable(OUT, `calendar-${year}`, html);
