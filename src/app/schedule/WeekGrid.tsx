"use client";

import { useRef } from "react";

type Acc = { id: number; name: string; color: string; active: boolean };

/** Accounts × weekdays tick grid. "All week" / "Clear" save clicking 7 boxes at a time. */
export function WeekGrid({ accounts, picked, days }: { accounts: Acc[]; picked: string[]; days: readonly string[] }) {
  const ref = useRef<HTMLTableElement>(null);
  const boxes = (sel: string) => Array.from(ref.current?.querySelectorAll<HTMLInputElement>(sel) ?? []);
  const toggleRow = (id: number) => {
    const b = boxes(`input[data-acc="${id}"]`);
    const on = !b.every((x) => x.checked);
    b.forEach((x) => (x.checked = on));
  };
  const clearDay = (d: number) => boxes(`input[data-day="${d}"]`).forEach((x) => (x.checked = false));
  const set = new Set(picked);
  return (
    <div className="table-wrap">
      <table className="sched grid-edit" ref={ref}>
        <thead>
          <tr>
            <th>Account</th>
            {days.map((d, i) => (
              <th key={d}>
                {d}
                <br />
                <button type="button" className="linkbtn" onClick={() => clearDay(i)} title={`Make ${d} a day off`}>off</button>
              </th>
            ))}
            <th></th>
          </tr>
        </thead>
        <tbody>
          {accounts.map((a) => (
            <tr key={a.id}>
              <td><span className={`chip c-${a.color}`}>{a.name}</span>{!a.active && <small style={{ color: "var(--muted)" }}> (hidden)</small>}</td>
              {days.map((d, i) => (
                <td key={d}>
                  <input
                    type="checkbox"
                    name="slot"
                    value={`${i}:${a.id}`}
                    data-acc={a.id}
                    data-day={i}
                    defaultChecked={set.has(`${i}:${a.id}`)}
                    aria-label={`${a.name} on ${d}`}
                  />
                </td>
              ))}
              <td><button type="button" className="linkbtn" onClick={() => toggleRow(a.id)}>all week</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
