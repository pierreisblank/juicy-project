import { DAYS, DAY_NAMES, coverage, loadSchedule, manilaWeekday, week, type Account, type Chatter, type Schedule } from "@/lib/schedule";

export function Chip({ a, dim = false }: { a: Account; dim?: boolean }) {
  return <span className={`chip c-${a.color}${dim ? " dim" : ""}`}>{a.name}</span>;
}

const names = (s: Schedule, ids: number[]) => ids.map((id) => s.accounts.find((a) => a.id === id)?.name ?? "?").join(", ");

/** One chatter's day: their accounts, or OFF with who covers for them. */
export function DayCell({ s, c, day, only }: { s: Schedule; c: Chatter; day: number; only?: number }) {
  const ids = week(s, c.user_id)[day];
  if (ids.length === 0) {
    const { covers, uncovered } = coverage(s, c, day);
    return (
      <div className="off">
        <span className="off-label">OFF</span>
        {covers.map((v) => (
          <span key={v.name} className="cover">{v.name}: {names(s, v.accounts)}</span>
        ))}
        {uncovered.length > 0 && <span className="cover gap">Nobody: {names(s, uncovered)}</span>}
      </div>
    );
  }
  return (
    <div className="chips">
      {ids
        .filter((id) => only === undefined || id === only)
        .map((id) => {
          const a = s.accounts.find((x) => x.id === id)!;
          return <Chip key={id} a={a} />;
        })}
    </div>
  );
}

/** The chatter's own week, for their home page. */
export async function MySchedule({ userId }: { userId: number }) {
  const s = await loadSchedule();
  const c = s.chatters.find((x) => x.user_id === userId);
  if (!c) {
    return (
      <div className="panel">
        <h2>Your schedule</h2>
        <p style={{ margin: 0, color: "var(--muted)" }}>You&apos;re not on the schedule yet. An admin will add you.</p>
      </div>
    );
  }
  const today = manilaWeekday();
  const shift = s.shifts.find((x) => x.id === c.shift_id);
  return (
    <div className="panel">
      <h2>Your schedule <span className="pill">{shift?.name}</span></h2>
      <div className="week-grid">
        {DAYS.map((d, i) => (
          <div key={d} className={`day-card${i === today ? " today" : ""}`}>
            <div className="day-name">{DAY_NAMES[i]}{i === today && <span className="pill">Today</span>}</div>
            <DayCell s={s} c={c} day={i} />
          </div>
        ))}
      </div>
    </div>
  );
}
