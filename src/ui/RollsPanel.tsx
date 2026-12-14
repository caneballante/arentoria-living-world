"use client";
/**
 * The month's dice, rolled at the table: the DM enters the law and gang d20s (and what any
 * trouble cost) and the sales push, before moving the clock four weeks.
 */
import { useState } from "react";
import { formatCp } from "./format";
import { duesFor, pushDcFor, TRACK_LABEL, TRACK_STAT, type TableTrack } from "./table-rules";
import type { BusinessPlanInput, Catalog } from "./types";

type Recorded = { refId: string; date: string; lines: string[] };
type TrackForm = { d20: string; note: string; costGp: string; closedDays: string; closed: string };
const blankTrack: TrackForm = { d20: "", note: "", costGp: "", closedDays: "", closed: "business" };
const blankPush = { who: "", skill: "", check: "", natural20: false, spendGp: "" };

const num = (s: string) => (s.trim() === "" ? NaN : Number(s));

export function RollsPanel({
  catalog,
  plan,
  recorded,
  busy,
  disabled,
  whyDisabled,
  onRecord,
  onRemove,
}: {
  catalog: Catalog;
  plan: BusinessPlanInput;
  recorded: Recorded[];
  busy: boolean;
  disabled: boolean;
  whyDisabled?: string;
  onRecord: (rolls: unknown) => Promise<boolean>;
  onRemove: (refId: string) => void;
}) {
  const table = catalog.table;
  const [tracks, setTracks] = useState<Record<TableTrack, TrackForm>>({ law: blankTrack, gangs: blankTrack });
  const [push, setPush] = useState(blankPush);
  if (!table || !plan.atTheTable) return null;

  const district = catalog.neighborhoods.find((n) => n.id === plan.neighborhood)?.name ?? plan.neighborhood;
  const outlets = [...new Set(plan.channels.filter((c) => c.share > 0).map((c) => c.type))];
  const setTrack = (t: TableTrack, patch: Partial<TrackForm>) => setTracks((x) => ({ ...x, [t]: { ...x[t], ...patch } }));
  const dc = pushDcFor(table, plan.neighborhood);
  const spendCp = Math.max(0, Math.round((num(push.spendGp) || 0) * 100));
  const bonus = Math.min(table.push.maxBonus, Math.floor(spendCp / table.push.cpPerBonus));
  const check = num(push.check);
  const pushTotal = Number.isFinite(check) ? check + bonus : NaN;
  const pushResult = !Number.isFinite(pushTotal) ? null : push.natural20 || pushTotal >= dc + table.push.greatMargin ? `great success: +${table.push.greatPct}% customers` : pushTotal >= dc ? `success: +${table.push.successPct}% customers` : "no luck";

  const build = () => {
    const rolls: Record<string, unknown> = {};
    for (const t of ["law", "gangs"] as const) {
      const f = tracks[t];
      const d20 = num(f.d20);
      if (!Number.isFinite(d20)) continue;
      const q = duesFor(table, plan, t, plan.atTheTable![t]);
      const trouble = d20 <= q.troubleOn;
      rolls[t] = {
        d20,
        ...(trouble
          ? {
              trouble: {
                note: f.note,
                ...(num(f.costGp) > 0 ? { costCp: Math.round(num(f.costGp) * 100) } : {}),
                ...(num(f.closedDays) > 0 ? { closedDays: Math.round(num(f.closedDays)), closed: f.closed } : {}),
              },
            }
          : {}),
      };
    }
    if (push.who.trim() && Number.isFinite(check)) rolls.push = { who: push.who, skill: push.skill, check: Math.round(check), natural20: push.natural20, spendCp };
    return rolls;
  };
  const rolls = build();
  const nothing = Object.keys(rolls).length === 0;

  return (
    <div className="panel panel-pad stack" style={{ gap: 12 }}>
      <div className="row">
        <h2>This month&rsquo;s rolls</h2>
        <span className="small muted">Lock in the orders, have the players roll, record it here, then move the clock 4 weeks.</span>
      </div>

      <div className="grid-2">
        {(["law", "gangs"] as const).map((t) => {
          const q = duesFor(table, plan, t, plan.atTheTable![t]);
          const f = tracks[t];
          const d20 = num(f.d20);
          const trouble = Number.isFinite(d20) && d20 <= q.troubleOn;
          return (
            <fieldset key={t} className="stack" style={{ gap: 8, border: "1px solid var(--border)", borderRadius: 8, padding: 10 }}>
              <legend className="small"><strong>{TRACK_LABEL[t]}</strong></legend>
              {q.pips === 0 ? (
                <p className="small muted" style={{ margin: 0 }}>No {TRACK_STAT[t]} pips in {district}: no roll.</p>
              ) : (
                <>
                  <p className="small" style={{ margin: 0 }}>
                    {q.tier.label}{q.monthlyCp > 0 ? ` (${formatCp(q.monthlyCp)} a month)` : ""}. Trouble on {q.troubleOn === 1 ? "a 1" : `1–${q.troubleOn}`}.
                  </p>
                  <label className="field">
                    <span>d20</span>
                    <input type="number" min={1} max={20} value={f.d20} onChange={(e) => setTrack(t, { d20: e.target.value })} aria-label={`${TRACK_LABEL[t]} d20`} />
                    {Number.isFinite(d20) && <span className="hint">{trouble ? "Trouble. Say what happened, and what it cost." : "No trouble this month."}</span>}
                  </label>
                  {trouble && (
                    <>
                      <label className="field">
                        <span>What happened <span className="hint">(the players read this)</span></span>
                        <input type="text" maxLength={300} value={f.note} placeholder={t === "law" ? "e.g. A watch sergeant fined us" : "e.g. The crew smashed the cart"} onChange={(e) => setTrack(t, { note: e.target.value })} />
                      </label>
                      <div className="grid-2">
                        <label className="field">
                          <span>It cost <span className="hint">(gp)</span></span>
                          <input type="number" min={0} value={f.costGp} onChange={(e) => setTrack(t, { costGp: e.target.value })} />
                        </label>
                        <label className="field">
                          <span>Days closed</span>
                          <input type="number" min={0} max={56} value={f.closedDays} onChange={(e) => setTrack(t, { closedDays: e.target.value })} />
                        </label>
                      </div>
                      {num(f.closedDays) > 0 && (
                        <label className="field">
                          <span>What was closed</span>
                          <select value={f.closed} onChange={(e) => setTrack(t, { closed: e.target.value })}>
                            <option value="business">The whole business</option>
                            {outlets.map((o) => (
                              <option key={o} value={o}>The {catalog.channels.find((c) => c.type === o)?.label.toLowerCase() ?? o}</option>
                            ))}
                          </select>
                        </label>
                      )}
                    </>
                  )}
                </>
              )}
            </fieldset>
          );
        })}
      </div>

      <fieldset className="stack" style={{ gap: 8, border: "1px solid var(--border)", borderRadius: 8, padding: 10 }}>
        <legend className="small"><strong>Sales push</strong> <span className="muted">(optional)</span></legend>
        <p className="small" style={{ margin: 0 }}>
          DC {dc} in {district}. Every {formatCp(table.push.cpPerBonus)} spent on samples, criers and favours adds +1 (up to +{table.push.maxBonus}). Success: +{table.push.successPct}% customers for the month; beat it by {table.push.greatMargin} or roll a natural 20: +{table.push.greatPct}%.
        </p>
        <div className="grid-2">
          <label className="field">
            <span>Who pitched</span>
            <input type="text" maxLength={80} value={push.who} onChange={(e) => setPush({ ...push, who: e.target.value })} />
          </label>
          <label className="field">
            <span>Skill</span>
            <input type="text" maxLength={40} value={push.skill} placeholder="e.g. Performance" onChange={(e) => setPush({ ...push, skill: e.target.value })} />
          </label>
          <label className="field">
            <span>Their check <span className="hint">(d20 + their modifiers)</span></span>
            <input type="number" value={push.check} onChange={(e) => setPush({ ...push, check: e.target.value })} />
          </label>
          <label className="field">
            <span>Gold spent <span className="hint">(gp)</span></span>
            <input type="number" min={0} value={push.spendGp} onChange={(e) => setPush({ ...push, spendGp: e.target.value })} />
          </label>
        </div>
        <label className="check">
          <input type="checkbox" checked={push.natural20} onChange={(e) => setPush({ ...push, natural20: e.target.checked })} />
          The die showed a natural 20
        </label>
        {pushResult && (
          <p className="small" style={{ margin: 0 }}>
            {check}{bonus > 0 ? ` + ${bonus} = ${pushTotal}` : ""} against DC {dc}: <strong>{pushResult}</strong>.
          </p>
        )}
      </fieldset>

      <div className="row">
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || disabled || nothing}
          title={whyDisabled ?? (nothing ? "Enter at least one roll" : undefined)}
          onClick={async () => {
            if (await onRecord(rolls)) {
              setTracks({ law: blankTrack, gangs: blankTrack });
              setPush(blankPush);
            }
          }}
        >
          Record the rolls
        </button>
        <span className="small muted">They take effect from tomorrow in the story, so the next 4 weeks are the month they belong to.</span>
      </div>

      {recorded.length > 0 && (
        <div className="stack" style={{ gap: 6 }}>
          <h3 className="small">Recorded since the last report</h3>
          {recorded.map((r) => (
            <div key={r.refId} className="row" style={{ gap: 10, alignItems: "flex-start" }}>
              <div className="small" style={{ flex: 1 }}>
                <strong>{r.date}</strong>
                <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                  {r.lines.map((l, i) => (
                    <li key={i}>{l}</li>
                  ))}
                </ul>
              </div>
              <button type="button" className="btn btn-small btn-ghost" disabled={busy} onClick={() => onRemove(r.refId)}>Take back</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
