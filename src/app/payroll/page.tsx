import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { query } from "@/lib/db";
import { peso } from "@/lib/payroll";
import {
  addDeduction, addEmployee, addPhStarterDeductions, deleteDeduction, runPayroll, updateDeduction, updateEmployee,
} from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Payroll" };

type Employee = { id: number; name: string; position: string; pay_type: string; rate: string; active: boolean };
type Deduction = { id: number; name: string; kind: string; value: string; cap: string | null; active: boolean };
type Run = { id: number; period_start: Date; period_end: Date; note: string; created_at: Date; count: number; total_net: string | null };

const TABS = [
  ["run", "Run payroll"],
  ["employees", "Employees"],
  ["deductions", "Deductions"],
  ["history", "History"],
] as const;

const unitLabel: Record<string, string> = { monthly: "Months (1 = full, 0.5 = half)", daily: "Days worked", hourly: "Hours worked" };
const day = (d: Date) => new Date(d).toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "numeric" });

export default async function PayrollPage({ searchParams }: { searchParams: Promise<{ tab?: string; error?: string }> }) {
  await requireAdmin();
  const { tab = "run", error } = await searchParams;

  const [employees, deductions] = await Promise.all([
    query<Employee>(`SELECT id, name, position, pay_type, rate, active FROM employees ORDER BY active DESC, name`),
    query<Deduction>(`SELECT id, name, kind, value, cap, active FROM deductions ORDER BY id`),
  ]);

  return (
    <div className="container">
      <div className="page-head"><h1>💵 Payroll Maker</h1><p>Add employees, set deductions, then run payroll to make payslips. Admins only.</p></div>
      <div className="tabs">
        {TABS.map(([k, label]) => (
          <Link key={k} href={`/payroll?tab=${k}`} className={tab === k ? "active" : ""}>{label}</Link>
        ))}
      </div>

      {tab === "run" && (
        <div className="panel">
          <h2>Run payroll</h2>
          {error === "dates" && <p className="error">Pick the start and end of the pay period.</p>}
          {employees.filter((e) => e.active).length === 0 ? (
            <div className="empty">Add employees first in the <Link href="/payroll?tab=employees">Employees</Link> tab.</div>
          ) : (
            <form action={runPayroll} className="stack">
              <div className="row">
                <label>Period start<input type="date" name="period_start" required /></label>
                <label>Period end<input type="date" name="period_end" required /></label>
                <label>Note<input name="note" placeholder="e.g. Dec 1–15 cutoff" /></label>
              </div>
              <p style={{ margin: 0, color: "var(--muted)", fontSize: ".9rem" }}>
                Active deductions: {deductions.filter((d) => d.active).map((d) => d.name).join(", ") || "none"}.
              </p>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Pay</th><th>Employee</th><th>Rate</th><th>Units</th><th>Additions (bonus, OT, allowance)</th></tr></thead>
                  <tbody>
                    {employees.filter((e) => e.active).map((e) => (
                      <tr key={e.id}>
                        <td><input type="checkbox" name={`include_${e.id}`} defaultChecked /></td>
                        <td><strong>{e.name}</strong><br /><span style={{ color: "var(--muted)" }}>{e.position}</span></td>
                        <td>{peso(e.rate)} / {e.pay_type === "monthly" ? "month" : e.pay_type === "daily" ? "day" : "hour"}</td>
                        <td><input name={`units_${e.id}`} type="number" step="0.01" min="0" defaultValue={e.pay_type === "monthly" ? 1 : 0} title={unitLabel[e.pay_type]} style={{ width: 110 }} /><br /><small style={{ color: "var(--muted)" }}>{unitLabel[e.pay_type]}</small></td>
                        <td><input name={`add_${e.id}`} type="number" step="0.01" defaultValue={0} style={{ width: 130 }} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div><button className="btn">Make payslips</button></div>
            </form>
          )}
        </div>
      )}

      {tab === "employees" && (
        <>
          <div className="panel">
            <h2>Add employee</h2>
            <form action={addEmployee} className="row">
              <label>Name<input name="name" required /></label>
              <label>Position<input name="position" /></label>
              <label style={{ flex: "0 0 140px" }}>Paid
                <select name="pay_type" defaultValue="monthly"><option value="monthly">Monthly</option><option value="daily">Daily</option><option value="hourly">Hourly</option></select>
              </label>
              <label style={{ flex: "0 0 140px" }}>Rate (₱)<input name="rate" type="number" step="0.01" min="0" required /></label>
              <button className="btn">Add</button>
            </form>
          </div>
          <div className="panel">
            <h2>Employees</h2>
            {employees.length === 0 ? <div className="empty">No employees yet.</div> : employees.map((e) => (
              <form key={e.id} action={updateEmployee} className="row" style={{ paddingBottom: 12, marginBottom: 12, borderBottom: "1px solid var(--line)" }}>
                <input type="hidden" name="id" value={e.id} />
                <label>Name<input name="name" defaultValue={e.name} required /></label>
                <label>Position<input name="position" defaultValue={e.position} /></label>
                <label style={{ flex: "0 0 130px" }}>Paid
                  <select name="pay_type" defaultValue={e.pay_type}><option value="monthly">Monthly</option><option value="daily">Daily</option><option value="hourly">Hourly</option></select>
                </label>
                <label style={{ flex: "0 0 130px" }}>Rate (₱)<input name="rate" type="number" step="0.01" min="0" defaultValue={e.rate} /></label>
                <label className="inline" style={{ flex: "0 0 auto" }}><input type="checkbox" name="active" defaultChecked={e.active} /> Active</label>
                <button className="btn small ghost">Save</button>
              </form>
            ))}
          </div>
        </>
      )}

      {tab === "deductions" && (
        <>
          <div className="panel">
            <h2>Add deduction</h2>
            <p style={{ marginTop: 0, color: "var(--muted)" }}>Each active deduction is taken from every payslip. Percent is of gross pay; the cap is the most it can take.</p>
            <form action={addDeduction} className="row">
              <label>Name<input name="name" required placeholder="e.g. SSS" /></label>
              <label style={{ flex: "0 0 130px" }}>Type
                <select name="kind" defaultValue="percent"><option value="percent">Percent</option><option value="fixed">Fixed ₱</option></select>
              </label>
              <label style={{ flex: "0 0 120px" }}>Value<input name="value" type="number" step="0.0001" min="0" required /></label>
              <label style={{ flex: "0 0 130px" }}>Cap ₱ (optional)<input name="cap" type="number" step="0.01" min="0" /></label>
              <button className="btn">Add</button>
            </form>
            {deductions.length === 0 && (
              <form action={addPhStarterDeductions} style={{ marginTop: 16 }}>
                <button className="btn small ghost">Add Philippine starter set (SSS, PhilHealth, Pag-IBIG)</button>
                <p style={{ margin: "6px 0 0", fontSize: ".85rem", color: "var(--muted)" }}>Starting values only. Check current rates before paying anyone. Withholding tax isn&apos;t automatic; add it as a fixed amount if needed.</p>
              </form>
            )}
          </div>
          <div className="panel">
            <h2>Deductions</h2>
            {deductions.length === 0 ? <div className="empty">No deductions yet.</div> : deductions.map((d) => (
              <div key={d.id} className="row" style={{ paddingBottom: 12, marginBottom: 12, borderBottom: "1px solid var(--line)" }}>
                <form action={updateDeduction} className="row" style={{ flex: 1 }}>
                  <input type="hidden" name="id" value={d.id} />
                  <label>Name<input name="name" defaultValue={d.name} required /></label>
                  <label style={{ flex: "0 0 120px" }}>Type
                    <select name="kind" defaultValue={d.kind}><option value="percent">Percent</option><option value="fixed">Fixed ₱</option></select>
                  </label>
                  <label style={{ flex: "0 0 110px" }}>Value<input name="value" type="number" step="0.0001" min="0" defaultValue={Number(d.value)} /></label>
                  <label style={{ flex: "0 0 120px" }}>Cap ₱<input name="cap" type="number" step="0.01" min="0" defaultValue={d.cap ?? ""} /></label>
                  <label className="inline" style={{ flex: "0 0 auto" }}><input type="checkbox" name="active" defaultChecked={d.active} /> Active</label>
                  <button className="btn small ghost">Save</button>
                </form>
                <form action={deleteDeduction}>
                  <input type="hidden" name="id" value={d.id} />
                  <button className="linkbtn">Delete</button>
                </form>
              </div>
            ))}
          </div>
        </>
      )}

      {tab === "history" && <History />}
    </div>
  );
}

async function History() {
  const runs = await query<Run>(`
    SELECT r.id, r.period_start, r.period_end, r.note, r.created_at, COUNT(p.id)::int AS count, SUM(p.net) AS total_net
    FROM payroll_runs r LEFT JOIN payslips p ON p.run_id = r.id
    GROUP BY r.id ORDER BY r.created_at DESC LIMIT 200`);
  return (
    <div className="panel">
      <h2>Past payroll runs</h2>
      {runs.length === 0 ? <div className="empty">No payroll runs yet.</div> : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Period</th><th>Note</th><th className="num">Payslips</th><th className="num">Total net</th><th></th></tr></thead>
            <tbody>
              {runs.map((r) => (
                <tr key={r.id}>
                  <td>{day(r.period_start)} – {day(r.period_end)}</td>
                  <td>{r.note}</td>
                  <td className="num">{r.count}</td>
                  <td className="num">{peso(r.total_net ?? 0)}</td>
                  <td><Link href={`/payroll/runs/${r.id}`}>Open</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
