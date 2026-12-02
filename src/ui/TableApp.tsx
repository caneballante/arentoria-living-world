"use client";
/**
 * The DM's board game table: set up three players, copy their tokens in each week,
 * settle the pay-or-roll cards, and read out each payday card. The server keeps the
 * game; this page only sends what happened at the table.
 */
import { useCallback, useEffect, useState } from "react";
import type { Answer, HistoryRow, InvestOrder, PaydayCard, Prompt, RollResult, TableDistrict, TablePlayer, TableView, Track, TrackLevels } from "./types";

type Loaded = { exists: true; view: TableView } | { exists: false; districts: TableDistrict[]; startingBankGp: number };

/** Bought for the week, per level. Quality and Production are the week's bake (the grid). */
const UPGRADES: { id: Track; label: string }[] = [
  { id: "advertising", label: "Advertising" },
  { id: "protection", label: "Protection" },
];
const COLORS = [
  { value: "#c0392b", label: "Red" },
  { value: "#2a78d6", label: "Blue" },
  { value: "#1b8a5a", label: "Green" },
  { value: "#c99a3b", label: "Gold" },
  { value: "#7d4bb5", label: "Purple" },
];
const ROLLS: { id: RollResult; label: string }[] = [
  { id: "paid", label: "Paid" },
  { id: "passed", label: "Made the roll" },
  { id: "failed", label: "Failed" },
  { id: "nat20", label: "Natural 20" },
];

async function api<T>(body?: unknown): Promise<T> {
  const res = await fetch("/api/table", body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
  return json as T;
}

const stars = (n: number) => "★".repeat(n) + "☆".repeat(Math.max(0, 5 - n));
const level = (n: number) => (n > 0 ? `+${n}` : "–");
const gangText = (range: number) => (range > 0 ? `gang on 1–${range}` : "no gangs");
const signed = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n)}`;

/** What each player has written down so far: the way to zero in on the right settings. */
function History({ rows }: { rows: HistoryRow[] }) {
  if (!rows.length) return null;
  return (
    <div className="stack" style={{ gap: 4 }}>
      <div className="tb-card-sub">History</div>
      <div className="tb-history-wrap">
        <table className="tb-history">
          <thead>
            <tr>
              <th scope="col">Wk</th>
              <th scope="col">Where</th>
              <th scope="col">Pies</th>
              <th scope="col">Quality</th>
              <th scope="col" title="Advertising">Ads</th>
              <th scope="col" title="Protection">Prot</th>
              <th scope="col">Sold</th>
              <th scope="col">Wasted</th>
              <th scope="col" title="Customers turned away">Turned away</th>
              <th scope="col">Week</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.week}>
                <td className="num">{r.week}</td>
                <td>{r.district}</td>
                <td className="num">{r.pies}</td>
                <td>{r.quality}</td>
                <td className="num">{level(r.advertising)}</td>
                <td className="num">{level(r.protection)}{r.gang ? " ✗" : ""}</td>
                <td className="num">{r.sold}</td>
                <td className="num">{r.wasted}</td>
                <td className="num">{r.turnedAway}</td>
                <td className="num">{signed(r.gp)} gp</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.some((r) => r.gang) && <span className="hint">✗ = a gang got through that week.</span>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

function Setup({ districts, startingBankGp, busy, onStart }: { districts: TableDistrict[]; startingBankGp: number; busy: boolean; onStart: (b: unknown) => void }) {
  const cheap = districts.filter((d) => !d.gold);
  const [rows, setRows] = useState(() => [0, 1, 2].map((i) => ({ name: `Player ${i + 1}`, color: COLORS[i]!.value, district: cheap[i % cheap.length]?.id ?? districts[0]!.id })));
  const [seed, setSeed] = useState("");
  const update = (i: number, patch: Partial<(typeof rows)[number]>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <section className="panel panel-pad stack" style={{ maxWidth: 760 }}>
      <div>
        <h2 style={{ margin: "0 0 4px" }}>Start a board game</h2>
        <p className="secondary" style={{ margin: 0 }}>
          Each player starts with {startingBankGp} gp and pays their district’s entry fee. Every player’s cart is its own simulated business; the game lasts eight weeks.
        </p>
      </div>
      {rows.map((r, i) => {
        const d = districts.find((x) => x.id === r.district);
        return (
          <div key={i} className="tb-setup-row">
            <label className="field">
              <span>Player {i + 1}</span>
              <input type="text" value={r.name} maxLength={40} onChange={(e) => update(i, { name: e.target.value })} />
            </label>
            <label className="field">
              <span>Colour</span>
              <select value={r.color} onChange={(e) => update(i, { color: e.target.value })}>
                {COLORS.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Starting district</span>
              <select value={r.district} onChange={(e) => update(i, { district: e.target.value })}>
                {districts.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name} · entry {x.entryGp} gp
                  </option>
                ))}
              </select>
              {d && <span className="hint">{d.tagline}</span>}
            </label>
            <button type="button" className="btn btn-small btn-ghost" aria-label={`Remove player ${i + 1}`} disabled={rows.length <= 1} onClick={() => setRows((x) => x.filter((_, j) => j !== i))}>
              Remove
            </button>
          </div>
        );
      })}
      <div className="row">
        <button type="button" className="btn btn-small" disabled={rows.length >= 4} onClick={() => setRows((x) => [...x, { name: `Player ${x.length + 1}`, color: COLORS[x.length % COLORS.length]!.value, district: cheap[0]?.id ?? districts[0]!.id }])}>
          Add a player
        </button>
      </div>
      <label className="field" style={{ maxWidth: 320 }}>
        <span>Seed <span className="hint">(optional: the same seed replays the same luck)</span></span>
        <input type="text" value={seed} maxLength={60} onChange={(e) => setSeed(e.target.value)} />
      </label>
      <div className="row">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => onStart({ action: "start", seed, players: rows })}>
          Start the game
        </button>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Invest
// ---------------------------------------------------------------------------

function Timeline({ p, weeks }: { p: TablePlayer; weeks: number }) {
  const slots = Array.from({ length: weeks }, (_, i) => i + 1);
  const cards = p.timeline.filter((c) => c.faceUp);
  if (!p.timeline.length) return null;
  return (
    <div className="tb-timeline" aria-label={`${p.name}'s timeline`}>
      {slots.map((w) => (
        <div key={w} className="tb-slot">
          <span className="tb-slot-week">W{w}</span>
          {p.timeline.filter((c) => c.week === w).map((c) => (
            <span key={c.id} className={c.faceUp ? "tb-chip up" : "tb-chip"} title={`${c.category}: ${c.label}`}>
              {c.category}
            </span>
          ))}
        </div>
      ))}
      <div className="tb-slot tb-slot-open">
        <span className="tb-slot-week">Until further notice</span>
        {cards.filter((c) => c.week === null).map((c) => (
          <span key={c.id} className="tb-chip up" title={c.label}>
            {c.category}
          </span>
        ))}
      </div>
    </div>
  );
}

function PlayerHead({ p }: { p: TablePlayer }) {
  const strikesHere = p.strikes[p.district] ?? 0;
  return (
    <div className="tb-head">
      <span className="tb-swatch" style={{ background: p.color }} aria-hidden="true" />
      <div style={{ minWidth: 0 }}>
        <div className="tb-name">{p.name}</div>
        <div className="small secondary">
          {p.out ? "Out of the game" : `${p.districtName} · ${p.carts === 2 ? "two carts" : "one cart"}`}
        </div>
      </div>
      <div className="spacer" />
      <div style={{ textAlign: "right" }}>
        <div className="tb-bank num">{p.bankGp} gp</div>
        <div className="small secondary">
          <span aria-label={`Reputation ${p.stars} of 5`}>{stars(p.stars)}</span>
          {strikesHere > 0 && <span className="tb-strike-badge"> {strikesHere} strike{strikesHere === 1 ? "" : "s"}</span>}
          {p.loanTaken && <span> · loan</span>}
        </div>
      </div>
    </div>
  );
}

/** The laminated card: circle how many pies and how good. The price is paid up front. */
function BakeGridPicker({ grid, names, quality, production, busy, onPick }: { grid: { pies: number; prices: number[] }[]; names: string[]; quality: number; production: number; busy: boolean; onPick: (quality: number, production: number) => void }) {
  return (
    <div className="stack" style={{ gap: 4 }}>
      <div className="tb-card-sub">This week's bake (paid now)</div>
      <table className="tb-grid">
        <thead>
          <tr>
            <th scope="col">Pies</th>
            {names.map((n) => (
              <th key={n} scope="col">{n}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grid.map((row, pi) => (
            <tr key={row.pies}>
              <th scope="row" className="num">{row.pies}</th>
              {row.prices.map((gp, qi) => (
                <td key={qi}>
                  <button type="button" aria-pressed={qi === quality && pi === production} disabled={busy} onClick={() => onPick(qi, pi)} aria-label={`${row.pies} ${names[qi]} pies, ${gp} gp`}>
                    {gp}
                  </button>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <span className="hint">Rent, wages and fuel are included. Payday hands back any bake money you didn't need.</span>
    </div>
  );
}

function InvestPanel({ p, view, busy, send }: { p: TablePlayer; view: TableView; busy: boolean; send: (b: unknown) => void }) {
  const inv = p.invest!;
  const order = inv.order;
  const set = (patch: Partial<InvestOrder>) => send({ action: "invest", playerId: p.id, order: { ...order, ...patch } });
  const setTrack = (t: Track, v: number) => set({ tracks: { ...order.tracks, [t]: Math.max(0, Math.min(view.rules.maxLevel, v)) } as TrackLevels });
  const dest = view.districts.find((d) => d.id === order.district);
  return (
    <section className="panel tb-player" style={{ borderTopColor: p.color }}>
      <PlayerHead p={p} />
      {p.showdown ? (
        <div className="tb-initiative">
          <strong>Record the fight.</strong> {p.showdown.crew.replace(/^the /, "The ")} came for {p.name} in {p.showdown.districtName} after last week's Street Roll. Who won? Win: the player takes {view.rules.gang.lootGp} gp of loot from the bank now. Lose: the cart must move this week.
          <div className="row" style={{ marginTop: 8 }}>
            <button type="button" className="btn btn-small" disabled={busy} onClick={() => send({ action: "showdown", playerId: p.id, result: "won" })}>
              The players won
            </button>
            <button type="button" className="btn btn-small" disabled={busy} onClick={() => send({ action: "showdown", playerId: p.id, result: "lost" })}>
              The crew won
            </button>
          </div>
        </div>
      ) : (
        <div className="stack" style={{ gap: 12, padding: "12px 14px" }}>
          <div className="grid-2">
            <label className="field">
              <span>District</span>
              <select value={order.district} disabled={busy} onChange={(e) => set({ district: e.target.value })}>
                {view.districts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                    {d.id === p.district ? " (here now)" : ` · move ${view.rules.moveFeeGp} + ${d.entryGp} gp`} · {gangText(d.gangRange)}
                  </option>
                ))}
              </select>
            </label>
            <div className="field">
              <span className="small secondary" style={{ fontWeight: 500 }}>Carts</span>
              <div className="seg" role="group" aria-label="Carts">
                <button type="button" aria-pressed={order.carts === 1} disabled={busy} onClick={() => set({ carts: 1 })}>
                  One
                </button>
                <button type="button" aria-pressed={order.carts === 2} disabled={busy} onClick={() => set({ carts: 2 })}>
                  Two{p.carts === 1 ? ` (${view.rules.secondCartGp} gp)` : ""}
                </button>
              </div>
            </div>
          </div>
          {p.mustMove && <p className="issues" style={{ margin: 0 }}>The crew wrecked this cart: it must move to another district this week.</p>}
          <BakeGridPicker grid={view.bake.carts[order.carts]} names={view.bake.qualityNames} quality={order.tracks.quality} production={order.tracks.production} busy={busy} onPick={(quality, production) => set({ tracks: { ...order.tracks, quality, production } })} />
          <div className="stack" style={{ gap: 6 }}>
            <div className="tb-card-sub">This week's Advertising and Protection (paid now)</div>
            {UPGRADES.map((t) => {
              const want = order.tracks[t.id];
              const each = dest?.levelCostGp ?? 10;
              return (
                <div key={t.id} className="tb-track">
                  <span className="tb-track-label">{t.label}</span>
                  <div className="seg" role="group" aria-label={`${t.label} this week`}>
                    {Array.from({ length: view.rules.maxLevel + 1 }, (_, n) => (
                      <button key={n} type="button" aria-pressed={want === n} disabled={busy} onClick={() => setTrack(t.id, n)} aria-label={`${t.label} ${n === 0 ? "none" : `+${n}`}, ${n * each} gp`}>
                        {n === 0 ? "None" : `+${n} · ${n * each}`}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
            <span className="hint">
              Paid every week, {dest?.levelCostGp ?? 10} gp a level in {dest?.name ?? "this district"}. Advertising brings {view.rules.advertisingBoostPct.slice(1).map((x) => `${x}%`).join(" / ")} more customers this week. Protection rolls one d6 a level against a gang ({dest ? gangText(dest.gangRange) : "see the map"}); {view.rules.gang.blockOn}+ blocks.
              {p.freeLevels > 0 && ` ${p.freeLevels} level${p.freeLevels === 1 ? "" : "s"} free this week (natural 20).`}
            </span>
          </div>
          <History rows={p.history} />
          <div className="tb-cost">
            {inv.items.length ? (
              <ul className="plain small">
                {inv.items.map((i, k) => (
                  <li key={k} className="row" style={{ justifyContent: "space-between" }}>
                    <span>{i.text}</span>
                    <span className="num">{i.gp} gp</span>
                  </li>
                ))}
              </ul>
            ) : (
              <span className="small secondary">No changes this week.</span>
            )}
            <div className="row" style={{ justifyContent: "space-between", fontWeight: 600 }}>
              <span>Pay to the bank: {inv.costGp} gp</span>
              <span className="num">Bank after: {inv.bankAfterGp} gp</span>
            </div>
          </div>
          {inv.errors.length > 0 && (
            <ul className="issues small" style={{ margin: 0 }}>
              {inv.errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      <Timeline p={p} weeks={view.weeks} />
    </section>
  );
}

// ---------------------------------------------------------------------------
// Pay or roll
// ---------------------------------------------------------------------------

function PromptCard({ p, pr, busy, send }: { p: TablePlayer; pr: Prompt & { answer: Answer | null }; busy: boolean; send: (b: unknown) => void }) {
  const answer = (a: Answer) => send({ action: "answer", playerId: p.id, decisionId: pr.decisionId, answer: a });
  const chosen = pr.answer;
  return (
    <article className={chosen ? "tb-prompt answered" : "tb-prompt"}>
      <div className="row" style={{ gap: 6 }}>
        <span className="badge">{pr.category}</span>
        <strong>{pr.title}</strong>
        {chosen && <span className="badge">Settled</span>}
      </div>
      {pr.text && <p style={{ margin: "6px 0 2px" }}>{pr.text}</p>}
      <p className="secondary" style={{ margin: "0 0 8px" }}>{pr.prompt}</p>
      {pr.kind === "trouble" ? (
        <>
          <div className="tb-dc">
            <span className="tb-dc-num">DC {pr.dc}</span>
            <span className="hint">{pr.dcBasis}</span>
          </div>
          <dl className="tb-outcomes small">
            <dt>Pay</dt>
            <dd>{pr.pay}</dd>
            <dt>Make the roll</dt>
            <dd>{pr.pass}</dd>
            <dt>Fail</dt>
            <dd>{pr.fail}</dd>
          </dl>
          <div className="seg" role="group" aria-label="What happened">
            {ROLLS.map((r) => (
              <button key={r.id} type="button" disabled={busy} aria-pressed={chosen?.kind === "trouble" && chosen.result === r.id} onClick={() => answer({ kind: "trouble", result: r.id })}>
                {r.label}
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="stack" style={{ gap: 6 }}>
          {pr.options!.map((o) => (
            <button key={o.id} type="button" className="btn tb-option" disabled={busy} aria-pressed={chosen?.kind === "offer" && chosen.optionId === o.id} onClick={() => answer({ kind: "offer", optionId: o.id })}>
              <span>{o.label}</span>
              <span className="hint">{o.description}</span>
            </button>
          ))}
        </div>
      )}
    </article>
  );
}

/** The Street Roll happens at the table; the app only needs to know if a gang took coins. */
function StreetRoll({ p, view, busy, send }: { p: TablePlayer; view: TableView; busy: boolean; send: (b: unknown) => void }) {
  const g = p.gang;
  if (!g) return null;
  const dice = g.protection;
  return (
    <div className="tb-street">
      <div className="row" style={{ gap: 6 }}>
        <span className="badge">Street Roll</span>
        <span className="small">
          d20: {gangText(g.range)}.{" "}
          {g.range > 0 && (dice > 0 ? `Protection +${dice}: roll ${dice} d6, any ${view.rules.gang.blockOn}+ blocks.` : "No Protection this week: nothing blocks.")}
        </span>
      </div>
      {g.range > 0 && (
        <div className="seg" role="group" aria-label="Did a gang get through?">
          <button type="button" aria-pressed={!g.took} disabled={busy} onClick={() => send({ action: "gang", playerId: p.id, took: false })}>
            No gang got through
          </button>
          <button type="button" aria-pressed={g.took} disabled={busy} onClick={() => send({ action: "gang", playerId: p.id, took: true })}>
            Gang took {g.takeGp} gp
          </button>
        </div>
      )}
      {g.took && <span className="hint">The player hands {g.takeGp} gp to the bank now and puts a Strike on the district.</span>}
      {g.took && g.fight && (
        <div className="tb-initiative">
          <strong>Second Strike: roll initiative now!</strong>{" "}
          {view.week < view.weeks
            ? `Play the fight. Record who won at the next Invest: that's when the player takes the ${view.rules.gang.lootGp} gp loot or moves.`
            : `Play the fight. If the players win, the ${view.rules.gang.lootGp} gp loot goes straight into the team's pot.`}
        </div>
      )}
    </div>
  );
}

function ResolvePanel({ p, view, busy, send }: { p: TablePlayer; view: TableView; busy: boolean; send: (b: unknown) => void }) {
  return (
    <section className="panel tb-player" style={{ borderTopColor: p.color }}>
      <PlayerHead p={p} />
      <div className="stack" style={{ gap: 10, padding: "12px 14px" }}>
        {p.out ? (
          <span className="secondary">Out of the game.</span>
        ) : (
          <>
            <StreetRoll p={p} view={view} busy={busy} send={send} />
            {p.prompts.length === 0 ? <span className="secondary">No cards this week.</span> : p.prompts.map((pr) => <PromptCard key={pr.decisionId} p={p} pr={pr} busy={busy} send={send} />)}
          </>
        )}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Payday cards
// ---------------------------------------------------------------------------


function Card({ c }: { c: PaydayCard }) {
  return (
    <article className="panel tb-card" style={{ borderTopColor: c.color }}>
      <header className="tb-card-head">
        <span className="tb-swatch" style={{ background: c.color }} aria-hidden="true" />
        <strong>{c.name}</strong>
        <span className="secondary">· {c.district} · Week {c.week}</span>
      </header>
      {c.story.length > 0 && (
        <ul className="plain stack" style={{ gap: 6 }}>
          {c.story.map((s, i) => (
            <li key={i}>
              <span>{s.text}</span>
              <div className="basis">{s.basis}</div>
            </li>
          ))}
        </ul>
      )}
      <p className="small secondary" style={{ margin: 0 }}>
        Baked {c.money.bake}. Paid {c.money.paidGp} gp in coins this week (bake {c.money.bakeGp} gp); takings {c.money.takingsGp} gp.
        {c.money.oneOffs.length > 0 && ` Includes ${c.money.oneOffs.map((o) => `${o.text} (${o.amountGp > 0 ? "+" : ""}${o.amountGp} gp)`).join("; ")}.`}
      </p>
      {c.turnedAway && <p className="small" style={{ margin: 0 }}>{c.turnedAway}</p>}
      <div>
        <div className="tb-card-sub">Table changes</div>
        <ol className="tb-changes">
          {c.lines.map((l, i) => (
            <li key={i} className={l.kind === "initiative" ? "tb-line-initiative" : l.kind === "out" ? "tb-line-out" : l.kind === "history" ? "tb-line-history" : undefined}>
              {l.text}
            </li>
          ))}
        </ol>
      </div>
      {c.comingUp?.length > 0 && (
        <p className="small" style={{ margin: 0 }}>
          <strong>Next week:</strong> {c.comingUp.join(" ")}
        </p>
      )}
      {c.stillActive.length > 0 && (
        <p className="small" style={{ margin: 0 }}>
          <strong>Still active:</strong> {c.stillActive.join(" · ")}
        </p>
      )}
    </article>
  );
}

// ---------------------------------------------------------------------------
// The table
// ---------------------------------------------------------------------------

export function TableApp() {
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api<Loaded>());
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const send = useCallback(async (body: unknown) => {
    setBusy(true);
    setError(null);
    try {
      setData(await api<Loaded>(body));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);

  if (!data) return <p className="secondary">{error ?? "Loading the table…"}</p>;
  if (!data.exists)
    return (
      <div className="stack">
        {error && <p className="issues">{error}</p>}
        <Setup districts={data.districts} startingBankGp={data.startingBankGp} busy={busy} onStart={send} />
      </div>
    );

  const v = data.view;
  const active = v.players.filter((p) => !p.out);
  const waiting = active.reduce((a, p) => a + p.waiting, 0);
  const investErrors = v.phase === "invest" ? active.flatMap((p) => p.invest?.errors ?? []).length + active.filter((p) => p.showdown).length : 0;
  const steps = [
    { id: "invest", label: "1 · Invest" },
    { id: "resolve", label: "2 · Street Roll & cards" },
    { id: "payday", label: "3 · Payday" },
  ];

  return (
    <div className="stack">
      <header className="panel panel-pad tb-bar no-print">
        <div>
          <h1 className="tb-title">{v.phase === "finished" ? "Game over" : `Week ${v.week} of ${v.weeks}`}</h1>
          {v.dates && (
            <span className="secondary small">
              {v.dates.from} – {v.dates.to}
            </span>
          )}
        </div>
        {v.phase !== "finished" && (
          <ol className="tb-steps">
            {steps.map((s) => (
              <li key={s.id} aria-current={s.id === v.phase ? "step" : undefined}>
                {s.label}
              </li>
            ))}
          </ol>
        )}
        <div className="spacer" />
        {v.canUndo && v.phase !== "resolve" && (
          <button type="button" className="btn btn-small" disabled={busy} onClick={() => send({ action: "undo" })}>
            Undo last payday
          </button>
        )}
        <button
          type="button"
          className="btn btn-small btn-ghost"
          disabled={busy}
          onClick={() => {
            if (window.confirm("Throw this game away and start a new one? This can't be undone.")) void send({ action: "reset" });
          }}
        >
          New game
        </button>
      </header>
      {error && <p className="issues">{error}</p>}

      {v.phase === "finished" && (
        <section className="panel panel-pad">
          <h2 style={{ marginTop: 0 }}>The team's pot</h2>
          <p style={{ marginTop: 0 }}>
            {v.team.profitGp > 0 ? (
              <>
                The team made <strong className="num">{v.team.profitGp} gp</strong> above its starting money: <strong className="num">{v.team.shareGp} gp</strong> each for {v.team.players} players. Add 10 gp per Renown token (and any loot from a week-{v.weeks} fight) before splitting.
              </>
            ) : (
              <>The team made no profit ({signed(v.team.profitGp)} gp), so there's nothing to split. Renown tokens still pay 10 gp each.</>
            )}
          </p>
          <h3 style={{ margin: "0 0 6px" }}>Each cart</h3>
          <ol className="tb-standings">
            {v.standings.map((s) => (
              <li key={s.playerId}>
                <span className="tb-swatch" style={{ background: s.color }} aria-hidden="true" />
                <strong>{s.name}</strong>
                <span className="num">{s.out ? "out" : `${s.scoreGp} gp`}</span>
                <span className="small secondary">
                  {s.out ? "" : `bank ${s.bankGp} gp${s.loanGp ? `, loan −${s.loanGp} gp` : ""} · ${stars(s.stars)}`}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {v.lastRound && v.phase !== "resolve" && (
        <section className="stack" style={{ gap: 10 }}>
          <div className="row">
            <h2 style={{ margin: 0 }}>Week {v.lastRound.week} payday</h2>
            <span className="secondary small">Read each card aloud; players make every table change. Team so far: {signed(v.team.profitGp)} gp.</span>
            <div className="spacer" />
            <button type="button" className="btn btn-small no-print" onClick={() => window.print()}>
              Print cards
            </button>
          </div>
          <div className="grid-cards">
            {v.lastRound.cards.map((c) => (
              <Card key={c.playerId} c={c} />
            ))}
          </div>
        </section>
      )}

      {v.phase === "invest" && (
        <section className="stack no-print" style={{ gap: 10 }}>
          <div className="row">
            <h2 style={{ margin: 0 }}>Invest</h2>
            <span className="secondary small">Copy each player’s coins, district and carts from the table.</span>
            <div className="spacer" />
            <button type="button" className="btn btn-primary" disabled={busy || investErrors > 0} onClick={() => send({ action: "run" })}>
              Run week {v.week}
            </button>
          </div>
          <div className="grid-cards">
            {v.players.map((p) =>
              p.out ? (
                <section key={p.id} className="panel tb-player" style={{ borderTopColor: p.color }}>
                  <PlayerHead p={p} />
                </section>
              ) : (
                <InvestPanel key={p.id} p={p} view={v} busy={busy} send={send} />
              ),
            )}
          </div>
        </section>
      )}

      {v.phase === "resolve" && (
        <section className="stack no-print" style={{ gap: 10 }}>
          <div className="row">
            <h2 style={{ margin: 0 }}>Street Roll & cards</h2>
            <span className="secondary small">{waiting ? `${waiting} card${waiting === 1 ? "" : "s"} still to settle. New cards can appear as the week plays on.` : "Everyone rolls a d20. Record any gang that got through, then Payday."}</span>
            <div className="spacer" />
            <button type="button" className="btn btn-small" disabled={busy} onClick={() => send({ action: "back" })}>
              Back to Invest
            </button>
            <button type="button" className="btn btn-primary" disabled={busy || waiting > 0} onClick={() => send({ action: "payday" })}>
              Payday
            </button>
          </div>
          <div className="grid-cards">
            {v.players.map((p) => (
              <ResolvePanel key={p.id} p={p} view={v} busy={busy} send={send} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
