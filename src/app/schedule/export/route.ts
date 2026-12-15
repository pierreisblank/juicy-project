import { currentUser } from "@/lib/auth";
import { DAY_NAMES, coverage, loadSchedule, readFilter, week } from "@/lib/schedule";

export const dynamic = "force-dynamic";

const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export async function GET(req: Request) {
  const user = await currentUser();
  if (!user || user.role === "chatter") return new Response("Not allowed", { status: 403 });
  const f = readFilter(new URL(req.url).searchParams.get("f") ?? "");
  const s = await loadSchedule();
  const acc = (id: number) => s.accounts.find((a) => a.id === id)?.name ?? "?";
  const lines = [["Shift", "Chatter", "Tag", ...DAY_NAMES].map(cell).join(",")];
  for (const sh of s.shifts) {
    if (f.kind === "shift" && f.id !== sh.id) continue;
    for (const c of s.chatters.filter((x) => x.shift_id === sh.id)) {
      const w = week(s, c.user_id);
      if (f.kind === "chatter" && f.id !== c.user_id) continue;
      if (f.kind === "account" && !w.some((d) => d.includes(f.id))) continue;
      const days = w.map((ids, day) => {
        if (ids.length === 0) {
          const { covers, uncovered } = coverage(s, c, day);
          const parts = covers.map((v) => `${v.name}: ${v.accounts.map(acc).join(", ")}`);
          if (uncovered.length) parts.push(`Nobody: ${uncovered.map(acc).join(", ")}`);
          return "OFF" + (parts.length ? ` (${parts.join("; ")})` : "");
        }
        return ids.filter((id) => f.kind !== "account" || id === f.id).map(acc).join(", ");
      });
      lines.push([sh.name, c.name, c.note ?? "", ...days].map(cell).join(","));
    }
  }
  return new Response("﻿" + lines.join("\n") + "\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="chatter-schedule.csv"`,
    },
  });
}
