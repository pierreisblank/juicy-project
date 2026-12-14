import { z } from "zod";
import { query } from "@/lib/db";
import { botFromRequest, unauthorized } from "@/lib/botAuth";

export const dynamic = "force-dynamic";

const Report = z.object({
  title: z.string().min(1).max(200),
  body: z.string().max(5000).optional().default(""),
  level: z.enum(["info", "success", "warning", "error"]).optional().default("info"),
});

/** A bot sends an update or report. Also counts as a heartbeat. */
export async function POST(req: Request) {
  const bot = await botFromRequest(req);
  if (!bot) return unauthorized();
  const json = await req.json().catch(() => null);
  const parsed = Report.safeParse(json);
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const { title, body, level } = parsed.data;
  const [row] = await query<{ id: string }>(
    `INSERT INTO bot_reports (tool_id, level, title, body) VALUES ($1,$2,$3,$4) RETURNING id`,
    [bot.id, level, title, body],
  );
  await query(`UPDATE tools SET last_seen_at = now() WHERE id = $1`, [bot.id]);
  return Response.json({ ok: true, id: row.id }, { status: 201 });
}
