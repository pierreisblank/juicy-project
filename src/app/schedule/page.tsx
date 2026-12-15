import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { COLORS, DAYS, loadSchedule, manilaWeekday, readFilter, week, type Filter, type Schedule } from "@/lib/schedule";
import { Chip, DayCell } from "@/components/Schedule";
import {
  addAccount, addChatter, addShift, deleteAccount, deleteShift, removeChatter, saveWeek, updateAccount, updateShift,
} from "./actions";
import { WeekGrid } from "./WeekGrid";

export const dynamic = "force-dynamic";
export const metadata = { title: "Schedule" };

type SP = { view?: string; f?: string; edit?: string; error?: string; saved?: string };
type View = "shift" | "account" | "chatter" | "setup";

function href(view: View, f: string, extra: Record<string, string> = {}) {
  const p = new URLSearchParams();
  if (view !== "shift") p.set("view", view);
  if (f && view !== "setup") p.set("f", f);
  for (const [k, v] of Object.entries(extra)) p.set(k, v);
  const q = p.toString();
  return "/schedule" + (q ? "?" + q : "");
}

export default async function SchedulePage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  if (user.role === "chatter") redirect("/");
  const isAdmin = user.role === "admin";
  const sp = await searchParams;
  const view: View = (["account", "chatter", "setup"] as const).find((v) => v === sp.view && (v !== "setup" || isAdmin)) ?? "shift";
  const fRaw = sp.f ?? "";
  const filter = readFilter(fRaw);
  const s = await loadSchedule();
  const editId = isAdmin ? Number(sp.edit) || 0 : 0;
  const back = href(view, fRaw);

  return (
    <div className="container wide">
      <div className="sched-head">
        <div className="page-head">
          <h1>Schedule</h1>
          <p>Weekly shift coverage: which creator accounts each chatter covers, day by day. Philippine time.</p>
        </div>
        <div className="sched-tools">
          <div className="tabs" style={{ margin: 0 }}>
            <Link href={href("shift", fRaw)} className={view === "shift" ? "active" : ""}>By shift</Link>
            <Link href={href("account", fRaw)} className={view === "account" ? "active" : ""}>By account</Link>
            <Link href={href("chatter", fRaw)} className={view === "chatter" ? "active" : ""}>By chatter</Link>
            {isAdmin && <Link href={href("setup", "")} className={view === "setup" ? "active" : ""}>Setup</Link>}
          </div>
          {view !== "setup" && (
            <>
              <FilterMenu s={s} view={view} filter={filter} />
              <a className="btn small ghost" href={`/schedule/export${fRaw ? "?f=" + encodeURIComponent(fRaw) : ""}`}>Export CSV</a>
            </>
          )}
        </div>
      </div>

      {sp.saved && <p className="notice" style={{ marginBottom: 20 }}>Saved.</p>}
      {sp.error === "dupe" && <p className="error" style={{ marginBottom: 20 }}>There&apos;s already an account with that name.</p>}
      {editId > 0 && <EditWeek s={s} userId={editId} back={back} />}

      {s.shifts.length === 0 || s.chatters.length === 0 ? (
        view === "setup" ? null : (
          <div className="empty">
            Nothing scheduled yet.{" "}
            {isAdmin ? <>Add shifts, creator accounts and chatters under <Link href="/schedule?view=setup">Setup</Link>.</> : "An admin will set it up."}
          </div>
        )
      ) : view === "shift" ? (
        <ByShift s={s} filter={filter} isAdmin={isAdmin} back={back} />
      ) : view === "account" ? (
        <ByAccount s={s} filter={filter} />
      ) : view === "chatter" ? (
        <ByChatter s={s} filter={filter} isAdmin={isAdmin} back={back} />
      ) : null}
      {view === "setup" && <Setup s={s} />}
    </div>
  );
}

function FilterMenu({ s, view, filter }: { s: Schedule; view: View; filter: Filter }) {
  const label =
    filter.kind === "shift" ? s.shifts.find((x) => x.id === filter.id)?.name
    : filter.kind === "account" ? s.accounts.find((x) => x.id === filter.id)?.name
    : filter.kind === "chatter" ? s.chatters.find((x) => x.user_id === filter.id)?.name
    : "All";
  return (
    <details className="dropdown">
      <summary>Filter: {label ?? "All"}</summary>
      <div className="dropdown-menu filter-menu">
        <Link href={href(view, "")}>All</Link>
        <strong>Shifts</strong>
        {s.shifts.map((x) => <Link key={x.id} href={href(view, `shift:${x.id}`)}>{x.name}</Link>)}
        <strong>Accounts</strong>
        {s.accounts.filter((a) => a.active).map((a) => <Link key={a.id} href={href(view, `account:${a.id}`)}>{a.name}</Link>)}
        <strong>Chatters</strong>
        {s.chatters.map((c) => <Link key={c.user_id} href={href(view, `chatter:${c.user_id}`)}>{c.name}</Link>)}
      </div>
    </details>
  );
}

const keepChatter = (s: Schedule, f: Filter, uid: number, shiftId: number) =>
  f.kind === "all" ||
  (f.kind === "shift" && f.id === shiftId) ||
  (f.kind === "chatter" && f.id === uid) ||
  (f.kind === "account" && week(s, uid).some((d) => d.includes(f.id)));

function DayHeads() {
  const today = manilaWeekday();
  return <>{DAYS.map((d, i) => <th key={d} className={i === today ? "today" : ""}>{d}</th>)}</>;
}

function ChatterName({ c, isAdmin, back }: { c: Schedule["chatters"][number]; isAdmin: boolean; back: string }) {
  const name = <strong>{c.name}</strong>;
  return (
    <>
      {isAdmin ? <Link href={back + (back.includes("?") ? "&" : "?") + "edit=" + c.user_id} title="Edit this chatter's week">{name}</Link> : name}
      {c.note && <> <span className="pill">{c.note}</span></>}
    </>
  );
}

function ByShift({ s, filter, isAdmin, back }: { s: Schedule; filter: Filter; isAdmin: boolean; back: string }) {
  const today = manilaWeekday();
  const only = filter.kind === "account" ? filter.id : undefined;
  const sections = s.shifts
    .map((sh) => ({ sh, rows: s.chatters.filter((c) => c.shift_id === sh.id && keepChatter(s, filter, c.user_id, sh.id)) }))
    .filter((x) => x.rows.length > 0);
  if (sections.length === 0) return <div className="empty">Nobody matches this filter.</div>;
  return (
    <>
      {sections.map(({ sh, rows }) => (
        <section key={sh.id} className="sched-section">
          <h2 className="shift-title">{sh.name} <span>{rows.length} chatter{rows.length === 1 ? "" : "s"}</span></h2>
          <div className="table-wrap">
            <table className="sched">
              <thead><tr><th className="who">Chatter</th><DayHeads /></tr></thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.user_id}>
                    <td className="who"><ChatterName c={c} isAdmin={isAdmin} back={back} /></td>
                    {DAYS.map((d, i) => (
                      <td key={d} className={i === today ? "today" : ""}><DayCell s={s} c={c} day={i} only={only} /></td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </>
  );
}

function ByAccount({ s, filter }: { s: Schedule; filter: Filter }) {
  const today = manilaWeekday();
  const sections = s.shifts
    .filter((sh) => filter.kind !== "shift" || filter.id === sh.id)
    .map((sh) => {
      const team = s.chatters.filter((c) => c.shift_id === sh.id && (filter.kind !== "chatter" || filter.id === c.user_id));
      const accounts = s.accounts.filter(
        (a) => (filter.kind !== "account" || filter.id === a.id) && team.some((c) => week(s, c.user_id).some((d) => d.includes(a.id))),
      );
      return { sh, team, accounts };
    })
    .filter((x) => x.accounts.length > 0);
  if (sections.length === 0) return <div className="empty">Nothing matches this filter.</div>;
  return (
    <>
      <p className="muted-note">Each account&apos;s chatters per day. <span className="cover gap">Nobody</span> means the account has no chatter that day in that shift.</p>
      {sections.map(({ sh, team, accounts }) => (
        <section key={sh.id} className="sched-section">
          <h2 className="shift-title">{sh.name} <span>{accounts.length} account{accounts.length === 1 ? "" : "s"}</span></h2>
          <div className="table-wrap">
            <table className="sched">
              <thead><tr><th className="who">Account</th><DayHeads /></tr></thead>
              <tbody>
                {accounts.map((a) => (
                  <tr key={a.id}>
                    <td className="who"><Chip a={a} /></td>
                    {DAYS.map((d, i) => {
                      const who = team.filter((c) => week(s, c.user_id)[i].includes(a.id));
                      return (
                        <td key={d} className={i === today ? "today" : ""}>
                          {who.length ? (
                            <div className="chips">{who.map((c) => <span key={c.user_id} className="chip c-gray">{c.name}</span>)}</div>
                          ) : (
                            <span className="cover gap">Nobody</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </>
  );
}

function ByChatter({ s, filter, isAdmin, back }: { s: Schedule; filter: Filter; isAdmin: boolean; back: string }) {
  const today = manilaWeekday();
  const only = filter.kind === "account" ? filter.id : undefined;
  const rows = s.chatters.filter((c) => keepChatter(s, filter, c.user_id, c.shift_id));
  if (rows.length === 0) return <div className="empty">Nobody matches this filter.</div>;
  return (
    <div className="table-wrap">
      <table className="sched">
        <thead><tr><th className="who">Chatter</th><th>Shift</th><DayHeads /><th className="num">Days on</th></tr></thead>
        <tbody>
          {rows.map((c) => {
            const w = week(s, c.user_id);
            return (
              <tr key={c.user_id}>
                <td className="who"><ChatterName c={c} isAdmin={isAdmin} back={back} /></td>
                <td><small>{s.shifts.find((x) => x.id === c.shift_id)?.name}</small></td>
                {DAYS.map((d, i) => <td key={d} className={i === today ? "today" : ""}><DayCell s={s} c={c} day={i} only={only} /></td>)}
                <td className="num">{w.filter((d) => d.length > 0).length}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

async function EditWeek({ s, userId, back }: { s: Schedule; userId: number; back: string }) {
  const c = s.chatters.find((x) => x.user_id === userId);
  if (!c) return null;
  const w = week(s, userId);
  const picked = w.flatMap((ids, d) => ids.map((id) => `${d}:${id}`));
  const used = new Set(w.flat());
  const accounts = s.accounts.filter((a) => a.active || used.has(a.id));
  return (
    <div className="panel edit-panel">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <h2 style={{ margin: 0 }}>{c.name}&apos;s week</h2>
        <Link href={back} className="btn small ghost">Close</Link>
      </div>
      <p style={{ color: "var(--muted)", marginTop: 6 }}>Tick the accounts {c.name} covers each day. A day with nothing ticked is a day off.</p>
      {accounts.length === 0 ? (
        <div className="empty">Add creator accounts under <Link href="/schedule?view=setup">Setup</Link> first.</div>
      ) : (
        <form action={saveWeek} className="stack">
          <input type="hidden" name="user_id" value={c.user_id} />
          <input type="hidden" name="back" value={back} />
          <div className="row">
            <label style={{ flex: "0 0 240px" }}>Shift
              <select name="shift_id" defaultValue={c.shift_id}>
                {s.shifts.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </label>
            <label style={{ flex: "0 0 200px" }}>Tag (optional)
              <input name="note" defaultValue={c.note ?? ""} maxLength={40} />
            </label>
          </div>
          <WeekGrid accounts={accounts} picked={picked} days={DAYS} />
          <div><button className="btn">Save week</button></div>
        </form>
      )}
    </div>
  );
}

async function Setup({ s }: { s: Schedule }) {
  const people = await query<{ id: number; name: string; username: string; role: string }>(
    `SELECT id, name, username, role FROM users WHERE id NOT IN (SELECT user_id FROM schedule_chatters)
     ORDER BY (role = 'chatter') DESC, lower(name)`,
  );
  const back = "/schedule?view=setup";
  return (
    <>
      <div className="panel">
        <h2>Shifts</h2>
        <p style={{ marginTop: 0, color: "var(--muted)" }}>Name each shift the way your team says it, e.g. &quot;8AM - 4PM PH&quot;. Order sets which shift shows first.</p>
        {s.shifts.length > 0 && (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Name</th><th className="num">Order</th><th></th><th></th></tr></thead>
              <tbody>
                {s.shifts.map((x) => (
                  <tr key={x.id}>
                    <td colSpan={3}>
                      <form action={updateShift} className="row" style={{ alignItems: "center" }}>
                        <input type="hidden" name="id" value={x.id} />
                        <input type="hidden" name="back" value={back} />
                        <input name="name" defaultValue={x.name} required maxLength={60} style={{ flex: 1, minWidth: 180 }} />
                        <input name="sort" type="number" defaultValue={x.sort} style={{ width: 80 }} aria-label="Order" />
                        <button className="btn small ghost">Save</button>
                      </form>
                    </td>
                    <td>
                      <form action={deleteShift}>
                        <input type="hidden" name="id" value={x.id} />
                        <input type="hidden" name="back" value={back} />
                        <button className="icon-x" title="Delete shift (its chatters come off the schedule)" aria-label={`Delete ${x.name}`}>×</button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <form action={addShift} className="row" style={{ marginTop: 14 }}>
          <input type="hidden" name="back" value={back} />
          <label>New shift<input name="name" required maxLength={60} /></label>
          <button className="btn">Add shift</button>
        </form>
      </div>

      <div className="panel">
        <h2>Creator accounts</h2>
        <p style={{ marginTop: 0, color: "var(--muted)" }}>The accounts chatters cover. Untick &quot;In use&quot; to hide one from the tick grid without losing its history.</p>
        {s.accounts.length > 0 && (
          <div className="table-wrap">
            <table>
              <tbody>
                {s.accounts.map((a) => (
                  <tr key={a.id}>
                    <td style={{ width: 200 }}><Chip a={a} dim={!a.active} /></td>
                    <td>
                      <form action={updateAccount} className="row" style={{ alignItems: "center" }}>
                        <input type="hidden" name="id" value={a.id} />
                        <input type="hidden" name="back" value={back} />
                        <input name="name" defaultValue={a.name} required maxLength={60} style={{ flex: 1, minWidth: 160 }} aria-label="Name" />
                        <ColorSelect value={a.color} />
                        <label className="inline"><input type="checkbox" name="active" defaultChecked={a.active} /> In use</label>
                        <button className="btn small ghost">Save</button>
                      </form>
                    </td>
                    <td>
                      <form action={deleteAccount}>
                        <input type="hidden" name="id" value={a.id} />
                        <input type="hidden" name="back" value={back} />
                        <button className="icon-x" title="Delete account (removes it from every day)" aria-label={`Delete ${a.name}`}>×</button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <form action={addAccount} className="row" style={{ marginTop: 14 }}>
          <input type="hidden" name="back" value={back} />
          <label>New account<input name="name" required maxLength={60} /></label>
          <label style={{ flex: "0 0 140px" }}>Colour<ColorSelect value={COLORS[s.accounts.length % COLORS.length]} /></label>
          <button className="btn">Add account</button>
        </form>
      </div>

      <div className="panel">
        <h2>Chatters on the schedule</h2>
        <p style={{ marginTop: 0, color: "var(--muted)" }}>You can also pick each chatter&apos;s shift in Admin → Members.</p>
        {s.shifts.length === 0 ? (
          <div className="empty">Add a shift first.</div>
        ) : (
          <>
            {s.chatters.length > 0 && (
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Chatter</th><th>Shift</th><th></th><th></th></tr></thead>
                  <tbody>
                    {s.chatters.map((c) => (
                      <tr key={c.user_id}>
                        <td><strong>{c.name}</strong> <small style={{ color: "var(--muted)" }}>@{c.username}</small></td>
                        <td>{s.shifts.find((x) => x.id === c.shift_id)?.name}</td>
                        <td><Link className="btn small ghost" href={`/schedule?edit=${c.user_id}`}>Edit week</Link></td>
                        <td>
                          <form action={removeChatter}>
                            <input type="hidden" name="user_id" value={c.user_id} />
                            <button className="icon-x" title="Take off the schedule" aria-label={`Remove ${c.name}`}>×</button>
                          </form>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {people.length > 0 && (
              <form action={addChatter} className="row" style={{ marginTop: 14 }}>
                <input type="hidden" name="back" value={back} />
                <label>Add to the schedule
                  <select name="user_id" required>
                    {people.map((p) => <option key={p.id} value={p.id}>{p.name} (@{p.username}){p.role !== "chatter" ? ` · ${p.role}` : ""}</option>)}
                  </select>
                </label>
                <label>Shift
                  <select name="shift_id" required>
                    {s.shifts.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                  </select>
                </label>
                <button className="btn">Add</button>
              </form>
            )}
          </>
        )}
      </div>
    </>
  );
}

function ColorSelect({ value }: { value: string }) {
  return (
    <select name="color" defaultValue={value} aria-label="Colour">
      {COLORS.map((c) => <option key={c} value={c}>{c}</option>)}
    </select>
  );
}
