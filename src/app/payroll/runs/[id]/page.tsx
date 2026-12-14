import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { one, query } from "@/lib/db";
import { peso, type DeductionLine } from "@/lib/payroll";
import { deleteRun } from "../../actions";
import { PrintButton } from "./PrintButton";

export const dynamic = "force-dynamic";
export const metadata = { title: "Payroll run" };

type Slip = { id: number; employee_name: string; units: string; gross: string; additions: string; deductions: DeductionLine[]; total_deductions: string; net: string };
const day = (d: Date) => new Date(d).toLocaleDateString("en-PH", { year: "numeric", month: "long", day: "numeric" });

export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const run = await one<{ id: number; period_start: Date; period_end: Date; note: string }>(
    `SELECT id, period_start, period_end, note FROM payroll_runs WHERE id = $1`, [Number(id) || 0]);
  if (!run) notFound();
  const slips = await query<Slip>(`SELECT * FROM payslips WHERE run_id = $1 ORDER BY employee_name`, [run.id]);
  const total = slips.reduce((s, p) => s + Number(p.net), 0);

  return (
    <div className="container">
      <div className="page-head">
        <h1>Payroll: {day(run.period_start)} – {day(run.period_end)}</h1>
        <p>{run.note} {run.note && "·"} {slips.length} payslips · Total net {peso(total)}</p>
      </div>
      <div className="row no-print" style={{ marginBottom: 24 }}>
        <Link className="btn ghost" href="/payroll?tab=history">Back</Link>
        <PrintButton />
        <form action={deleteRun}><input type="hidden" name="id" value={run.id} /><button className="linkbtn">Delete this run</button></form>
      </div>

      {slips.map((p) => (
        <div className="panel" key={p.id} style={{ breakInside: "avoid" }}>
          <h2 style={{ marginBottom: 4 }}>{p.employee_name}</h2>
          <p style={{ marginTop: 0, color: "var(--muted)" }}>Juicy Management payslip · {day(run.period_start)} – {day(run.period_end)}</p>
          <table>
            <tbody>
              <tr><td>Gross pay ({Number(p.units)} units)</td><td className="num">{peso(p.gross)}</td></tr>
              {Number(p.additions) !== 0 && <tr><td>Additions</td><td className="num">{peso(p.additions)}</td></tr>}
              {p.deductions.map((d, i) => (
                <tr key={i}><td>Less: {d.name}</td><td className="num">−{peso(d.amount)}</td></tr>
              ))}
              <tr><td>Total deductions</td><td className="num">−{peso(p.total_deductions)}</td></tr>
              <tr><td><strong>Net pay</strong></td><td className="num"><strong>{peso(p.net)}</strong></td></tr>
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
