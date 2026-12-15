import Link from "next/link";
import { requireUser, type User } from "@/lib/auth";
import { query } from "@/lib/db";
import {
  displayName, fmtDateTime, fmtDay, fmtDuration, fmtTime, hours, linkedDiscordId, listChatters, listShifts, openShifts,
  readFilters, toLocalInput, type Shift,
} from "@/lib/attendance";
import { closeShift, deleteShift, editShift, linkChatter } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Chatter Attendance" };

type SP = { tab?: string; from?: string; to?: string; who?: string; error?: string };

export default async function AttendancePage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const isAdmin = user.role === "admin";
  const tab = isAdmin && sp.tab === "chatters" ? "chatters" : "log";

  return (
    <div className="container">
      <div className="page-head">
        <h1>Chatter Attendance</h1>
        <p>
          Chatters type <code>/clockin</code> and <code>/clockout</code> in Discord. Every shift lands here. Times are Philippine time.
        </p>
      </div>
      {isAdmin && (
        <div className="tabs">
          <Link href="/attendance" className={tab === "log" ? "active" : ""}>Shifts</Link>
          <Link href="/attendance?tab=chatters" className={tab === "chatters" ? "active" : ""}>Chatters</Link>
        </div>
      )}
      {tab === "chatters" ? <Chatters /> : isAdmin ? <AdminLog sp={sp} /> : <MemberLog sp={sp} user={user} />}
    </div>
  );
}

function qs(f: { from: string; to: string; who: string }) {
  const p = new URLSearchParams({ from: f.from, to: f.to });
  if (f.who) p.set("who", f.who);
  return p.toString();
}

function totalsByChatter(shifts: Shift[]) {
  const m = new Map<string, { name: string; shifts: number; seconds: number; open: boolean }>();
  for (const s of shifts) {
    const t = m.get(s.discord_id) ?? { name: displayName(s), shifts: 0, seconds: 0, open: false };
    t.shifts++;
    t.seconds += s.seconds;
    t.open ||= !s.clock_out;
    m.set(s.discord_id, t);
  }
  return [...m.entries()].sort((a, b) => b[1].seconds - a[1].seconds);
}

async function AdminLog({ sp }: { sp: SP }) {
  const f = readFilters(sp);
  const [shifts, open, chatters] = await Promise.all([listShifts(f), openShifts(), listChatters()]);
  const back = `/attendance?${qs(f)}`;
  const totals = totalsByChatter(shifts);
  const totalSeconds = shifts.reduce((n, s) => n + s.seconds, 0);

  return (
    <>
      <div className="panel">
        <h2>On the clock now <span className="pill">{open.length}</span></h2>
        {open.length === 0 ? (
          <p style={{ margin: 0, color: "var(--muted)" }}>Nobody is clocked in right now.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Chatter</th><th>Clocked in</th><th>So far</th><th></th></tr></thead>
              <tbody>
                {open.map((s) => (
                  <tr key={s.id}>
                    <td><span className="status online">{displayName(s)}</span></td>
                    <td>{fmtDateTime(s.clock_in)}</td>
                    <td>{fmtDuration(s.seconds)}</td>
                    <td>
                      <form action={closeShift}>
                        <input type="hidden" name="id" value={s.id} />
                        <input type="hidden" name="back" value={back} />
                        <button className="btn small ghost" title="For when someone forgot to /clockout">Clock out now</button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="panel">
        <form className="row" method="get" action="/attendance">
          <label style={{ flex: "0 0 170px" }}>From<input type="date" name="from" defaultValue={f.from} /></label>
          <label style={{ flex: "0 0 170px" }}>To<input type="date" name="to" defaultValue={f.to} /></label>
          <label>Chatter
            <select name="who" defaultValue={f.who}>
              <option value="">Everyone</option>
              {chatters.map((c) => <option key={c.discord_id} value={c.discord_id}>{c.discord_name}</option>)}
            </select>
          </label>
          <button className="btn">Show</button>
          <a className="btn ghost" href={`/attendance/export?${qs(f)}`}>Download CSV</a>
        </form>
      </div>

      <div className="panel">
        <h2>Hours from {fmtDay(f.from + "T12:00:00+08:00")} to {fmtDay(f.to + "T12:00:00+08:00")}</h2>
        {totals.length === 0 ? (
          <div className="empty">No shifts in these dates.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Chatter</th><th className="num">Shifts</th><th className="num">Time</th><th className="num">Hours</th></tr></thead>
              <tbody>
                {totals.map(([id, t]) => (
                  <tr key={id}>
                    <td><Link href={`/attendance?${qs({ ...f, who: id })}`}>{t.name}</Link>{t.open && <span className="pill" style={{ marginLeft: 8 }}>on the clock</span>}</td>
                    <td className="num">{t.shifts}</td>
                    <td className="num">{fmtDuration(t.seconds)}</td>
                    <td className="num">{hours(t.seconds)}</td>
                  </tr>
                ))}
              </tbody>
              {totals.length > 1 && (
                <tfoot><tr><th>Total</th><th className="num">{shifts.length}</th><th className="num">{fmtDuration(totalSeconds)}</th><th className="num">{hours(totalSeconds)}</th></tr></tfoot>
              )}
            </table>
          </div>
        )}
      </div>

      <div className="panel">
        <h2>Shift log</h2>
        {sp.error === "times" && <p className="error" style={{ marginBottom: 12 }}>Those times didn&apos;t work. Clock out has to be after clock in.</p>}
        <ShiftTable shifts={shifts} admin back={back} />
      </div>
    </>
  );
}

async function MemberLog({ sp, user }: { sp: SP; user: User }) {
  const discordId = await linkedDiscordId(user);
  if (!discordId) {
    return (
      <div className="empty">
        Your Discord account isn&apos;t linked to your login yet. Clock in once with <code>/clockin</code> in Discord, then ask an admin to link you.
      </div>
    );
  }
  const f = readFilters(sp);
  const [shifts, open] = await Promise.all([listShifts(f, discordId), openShifts(discordId)]);
  const total = shifts.reduce((n, s) => n + s.seconds, 0);
  return (
    <>
      <div className="panel">
        <h2>Your status</h2>
        {open[0] ? (
          <p style={{ margin: 0 }}><span className="status online">On the clock</span> since {fmtDateTime(open[0].clock_in)} ({fmtDuration(open[0].seconds)} so far)</p>
        ) : (
          <p style={{ margin: 0 }}><span className="status">Clocked out</span></p>
        )}
      </div>
      <div className="panel">
        <form className="row" method="get" action="/attendance">
          <label style={{ flex: "0 0 170px" }}>From<input type="date" name="from" defaultValue={f.from} /></label>
          <label style={{ flex: "0 0 170px" }}>To<input type="date" name="to" defaultValue={f.to} /></label>
          <button className="btn">Show</button>
          <a className="btn ghost" href={`/attendance/export?${qs(f)}`}>Download CSV</a>
        </form>
        <p style={{ margin: "16px 0 0" }}>
          <strong>{fmtDuration(total)}</strong> over {shifts.length} shift{shifts.length === 1 ? "" : "s"} ({hours(total)} hours).
        </p>
      </div>
      <div className="panel">
        <h2>Your shifts</h2>
        <ShiftTable shifts={shifts} />
      </div>
    </>
  );
}

function ShiftTable({ shifts, admin = false, back = "/attendance" }: { shifts: Shift[]; admin?: boolean; back?: string }) {
  if (shifts.length === 0) return <div className="empty">No shifts in these dates.</div>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr><th>Date</th>{admin && <th>Chatter</th>}<th>Clock in</th><th>Clock out</th><th className="num">Time</th>{admin && <th></th>}</tr>
        </thead>
        <tbody>
          {shifts.map((s) => (
            <tr key={s.id}>
              <td>{fmtDay(s.clock_in)}</td>
              {admin && <td><strong>{displayName(s)}</strong>{s.linked_name && <><br /><span style={{ color: "var(--muted)" }}>{s.discord_name}</span></>}</td>}
              <td>{fmtTime(s.clock_in)}</td>
              <td>
                {s.clock_out ? (
                  <>
                    {fmtTime(s.clock_out)}
                    {fmtDay(s.clock_out) !== fmtDay(s.clock_in) && <><br /><small style={{ color: "var(--muted)" }}>{fmtDay(s.clock_out)}</small></>}
                    {s.closed_by === "admin" && <><br /><small style={{ color: "var(--muted)" }}>set by admin</small></>}
                  </>
                ) : (
                  <span className="status online">On the clock</span>
                )}
              </td>
              <td className="num">{fmtDuration(s.seconds)}</td>
              {admin && (
                <td>
                  <details>
                    <summary className="linkbtn">Edit</summary>
                    <form action={editShift} className="stack" style={{ marginTop: 8, minWidth: 220 }}>
                      <input type="hidden" name="id" value={s.id} />
                      <input type="hidden" name="back" value={back} />
                      <label>Clock in<input type="datetime-local" name="clock_in" defaultValue={toLocalInput(s.clock_in)} required /></label>
                      <label>Clock out<input type="datetime-local" name="clock_out" defaultValue={s.clock_out ? toLocalInput(s.clock_out) : ""} /></label>
                      <div className="row" style={{ alignItems: "center" }}>
                        <button className="btn small">Save</button>
                      </div>
                    </form>
                    <form action={deleteShift} style={{ marginTop: 8 }}>
                      <input type="hidden" name="id" value={s.id} />
                      <input type="hidden" name="back" value={back} />
                      <button className="linkbtn">Delete shift</button>
                    </form>
                  </details>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

async function Chatters() {
  const [chatters, members] = await Promise.all([
    listChatters(),
    query<{ id: number; name: string; username: string }>(`SELECT id, name, username FROM users ORDER BY name`),
  ]);
  return (
    <div className="panel">
      <h2>Chatters</h2>
      <p style={{ marginTop: 0, color: "var(--muted)" }}>
        Everyone who has used <code>/clockin</code>. Link a chatter to their login so they can see their own shifts. Linked chatters show by their site name.
      </p>
      {chatters.length === 0 ? (
        <div className="empty">Nobody has clocked in yet.</div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Discord name</th><th className="num">Shifts</th><th>Last clock-in</th><th>Site login</th></tr></thead>
            <tbody>
              {chatters.map((c) => (
                <tr key={c.discord_id}>
                  <td><strong>{c.discord_name}</strong><br /><small style={{ color: "var(--muted)" }}>ID {c.discord_id}</small></td>
                  <td className="num">{c.shifts}</td>
                  <td>{fmtDateTime(c.last_seen)}</td>
                  <td>
                    <form action={linkChatter} className="row" style={{ gap: 6, alignItems: "center" }}>
                      <input type="hidden" name="discord_id" value={c.discord_id} />
                      <select name="user_id" defaultValue={c.user_id ?? ""}>
                        <option value="">Not linked</option>
                        {members.map((m) => <option key={m.id} value={m.id}>{m.name} (@{m.username})</option>)}
                      </select>
                      <button className="btn small ghost">Save</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
