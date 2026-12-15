import { type User } from "@/lib/auth";
import {
  fmtDateTime, fmtDay, fmtDuration, fmtTime, hours, linkedDiscordId, listShifts, openShifts, readFilters, toLocalInput, displayName, type Shift,
} from "@/lib/attendance";
import { deleteShift, editShift } from "@/app/attendance/actions";

export type SP = { tab?: string; from?: string; to?: string; who?: string; error?: string };

export function qs(f: { from: string; to: string; who: string }) {
  const p = new URLSearchParams({ from: f.from, to: f.to });
  if (f.who) p.set("who", f.who);
  return p.toString();
}


export async function MemberLog({ sp, user, path = "/attendance" }: { sp: SP; user: User; path?: string }) {
  const discordId = await linkedDiscordId(user);
  if (!discordId) {
    return (
      <div className="empty">
        Your Discord ID isn&apos;t on your account yet, so the clock-in bot won&apos;t accept you. Ask an admin to add it under Admin → Members.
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
        <form className="row" method="get" action={path}>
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


export function ShiftTable({ shifts, admin = false, back = "/attendance" }: { shifts: Shift[]; admin?: boolean; back?: string }) {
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

