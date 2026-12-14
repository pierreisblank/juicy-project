import { query } from "@/lib/db";
import { botFromRequest, unauthorized } from "@/lib/botAuth";

export const dynamic = "force-dynamic";

/** A bot says "I'm still running". Send every minute or two to show as Online. */
export async function POST(req: Request) {
  const bot = await botFromRequest(req);
  if (!bot) return unauthorized();
  await query(`UPDATE tools SET last_seen_at = now() WHERE id = $1`, [bot.id]);
  return Response.json({ ok: true });
}
