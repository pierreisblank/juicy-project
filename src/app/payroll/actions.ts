"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { pool, query } from "@/lib/db";
import { computePayslip, type DeductionRule, type PayType } from "@/lib/payroll";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const num = (fd: FormData, k: string) => {
  const n = Number(str(fd, k));
  return Number.isFinite(n) ? n : 0;
};

export async function addEmployee(fd: FormData) {
  await requireAdmin();
  const name = str(fd, "name");
  if (!name) return;
  const payType = (["monthly", "daily", "hourly"].includes(str(fd, "pay_type")) ? str(fd, "pay_type") : "monthly") as PayType;
  await query(`INSERT INTO employees (name, position, pay_type, rate) VALUES ($1,$2,$3,$4)`, [name, str(fd, "position"), payType, Math.max(0, num(fd, "rate"))]);
  revalidatePath("/payroll");
}

export async function updateEmployee(fd: FormData) {
  await requireAdmin();
  const payType = (["monthly", "daily", "hourly"].includes(str(fd, "pay_type")) ? str(fd, "pay_type") : "monthly") as PayType;
  await query(`UPDATE employees SET name=$1, position=$2, pay_type=$3, rate=$4, active=$5 WHERE id=$6`, [
    str(fd, "name"), str(fd, "position"), payType, Math.max(0, num(fd, "rate")), fd.get("active") === "on", Number(fd.get("id")),
  ]);
  revalidatePath("/payroll");
}

export async function addDeduction(fd: FormData) {
  await requireAdmin();
  const name = str(fd, "name");
  if (!name) return;
  const kind = str(fd, "kind") === "fixed" ? "fixed" : "percent";
  const cap = str(fd, "cap") === "" ? null : Math.max(0, num(fd, "cap"));
  await query(`INSERT INTO deductions (name, kind, value, cap) VALUES ($1,$2,$3,$4)`, [name, kind, Math.max(0, num(fd, "value")), cap]);
  revalidatePath("/payroll");
}

export async function updateDeduction(fd: FormData) {
  await requireAdmin();
  const kind = str(fd, "kind") === "fixed" ? "fixed" : "percent";
  const cap = str(fd, "cap") === "" ? null : Math.max(0, num(fd, "cap"));
  await query(`UPDATE deductions SET name=$1, kind=$2, value=$3, cap=$4, active=$5 WHERE id=$6`, [
    str(fd, "name"), kind, Math.max(0, num(fd, "value")), cap, fd.get("active") === "on", Number(fd.get("id")),
  ]);
  revalidatePath("/payroll");
}

export async function deleteDeduction(fd: FormData) {
  await requireAdmin();
  await query(`DELETE FROM deductions WHERE id = $1`, [Number(fd.get("id"))]);
  revalidatePath("/payroll");
}

/** Adds employee-share starter rules for SSS, PhilHealth and Pag-IBIG. Rates change; check them before use. */
export async function addPhStarterDeductions() {
  await requireAdmin();
  await query(`
    INSERT INTO deductions (name, kind, value, cap) VALUES
      ('SSS (employee share)', 'percent', 5, 1750),
      ('PhilHealth (employee share)', 'percent', 2.5, 2500),
      ('Pag-IBIG (employee share)', 'percent', 2, 200)`);
  revalidatePath("/payroll");
}

export async function runPayroll(fd: FormData) {
  const me = await requireAdmin();
  const start = str(fd, "period_start");
  const end = str(fd, "period_end");
  if (!start || !end) redirect("/payroll?error=dates");

  const employees = await query<{ id: number; name: string; pay_type: PayType; rate: string }>(
    `SELECT id, name, pay_type, rate FROM employees WHERE active ORDER BY name`,
  );
  const rules = (await query<{ id: number; name: string; kind: "percent" | "fixed"; value: string; cap: string | null }>(
    `SELECT id, name, kind, value, cap FROM deductions WHERE active ORDER BY id`,
  )).map<DeductionRule>((r) => ({ ...r, value: Number(r.value), cap: r.cap == null ? null : Number(r.cap) }));

  const client = await pool.connect();
  let runId: number;
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{ id: number }>(
      `INSERT INTO payroll_runs (period_start, period_end, note, created_by) VALUES ($1,$2,$3,$4) RETURNING id`,
      [start, end, str(fd, "note"), me.id],
    );
    runId = rows[0].id;
    for (const e of employees) {
      if (fd.get(`include_${e.id}`) !== "on") continue;
      const units = Math.max(0, num(fd, `units_${e.id}`));
      const additions = num(fd, `add_${e.id}`);
      const p = computePayslip({ payType: e.pay_type, rate: Number(e.rate), units, additions, rules });
      await client.query(
        `INSERT INTO payslips (run_id, employee_id, employee_name, units, gross, additions, deductions, total_deductions, net)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [runId, e.id, e.name, units, p.gross, additions, JSON.stringify(p.deductions), p.totalDeductions, p.net],
      );
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  revalidatePath("/payroll");
  redirect(`/payroll/runs/${runId}`);
}

export async function deleteRun(fd: FormData) {
  await requireAdmin();
  await query(`DELETE FROM payroll_runs WHERE id = $1`, [Number(fd.get("id"))]);
  revalidatePath("/payroll");
  redirect("/payroll?tab=history");
}
