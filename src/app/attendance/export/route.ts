import { currentUser } from "@/lib/auth";
import { fmtDay, fmtTime, hours, linkedDiscordId, listShifts, readFilters, displayName } from "@/lib/attendance";

export const dynamic = "force-dynamic";

const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return new Response("Log in first", { status: 401 });
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const f = readFilters(sp);
  let only: string | null = null;
  if (user.role !== "admin") {
    only = await linkedDiscordId(user);
    if (!only) return new Response("Your Discord account isn't linked yet", { status: 403 });
  }
  const shifts = await listShifts(f, only, 100_000);
  const lines = [
    ["Chatter", "Discord name", "Discord ID", "Date", "Clock in", "Clock out", "Hours"].join(","),
    ...shifts
      .slice()
      .reverse()
      .map((s) =>
        [displayName(s), s.discord_name, s.discord_id, fmtDay(s.clock_in), fmtTime(s.clock_in), s.clock_out ? `${fmtDay(s.clock_out)} ${fmtTime(s.clock_out)}` : "still clocked in", hours(s.seconds)]
          .map((v) => cell(String(v)))
          .join(","),
      ),
  ];
  return new Response("﻿" + lines.join("\n") + "\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="chatter-attendance_${f.from}_to_${f.to}.csv"`,
    },
  });
}
