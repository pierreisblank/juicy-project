export type PayType = "monthly" | "daily" | "hourly";
export type DeductionRule = { id: number; name: string; kind: "percent" | "fixed"; value: number; cap: number | null };
export type DeductionLine = { name: string; amount: number };

export const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Gross pay for a period.
 * - monthly: units = fraction of the month to pay (1 = full month, 0.5 = semi-monthly cutoff)
 * - daily: units = days worked
 * - hourly: units = hours worked
 */
export function grossPay(payType: PayType, rate: number, units: number) {
  return round2(rate * units);
}

/** Applies each active deduction rule to the gross pay. Percent rules can be capped. */
export function applyDeductions(gross: number, rules: DeductionRule[]): DeductionLine[] {
  return rules.map((r) => {
    let amount = r.kind === "percent" ? (gross * r.value) / 100 : r.value;
    if (r.cap != null && amount > r.cap) amount = r.cap;
    return { name: r.name, amount: round2(Math.max(0, amount)) };
  });
}

export function computePayslip(opts: {
  payType: PayType;
  rate: number;
  units: number;
  additions: number;
  rules: DeductionRule[];
}) {
  const gross = grossPay(opts.payType, opts.rate, opts.units);
  const deductions = applyDeductions(gross, opts.rules);
  const totalDeductions = round2(deductions.reduce((s, d) => s + d.amount, 0));
  const net = round2(gross + opts.additions - totalDeductions);
  return { gross, deductions, totalDeductions, net };
}

export const peso = (n: number | string) =>
  "₱" + Number(n).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
