import "server-only";
import { one, query } from "./db";
import type { User } from "./auth";

export const TZ = "Asia/Manila";

export type Shift = {
  id: string;
  discord_id: string;
  discord_name: string;
  clock_in: Date;
  clock_out: Date | null;
  closed_by: string | null;
  seconds: number;
  linked_name: string | null;
};

/** Today's date in Manila as YYYY-MM-DD. */
export function manilaToday(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return d.toLocaleDateString("en-CA", { timeZone: TZ });
}

const isDate = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

export type Filters = { from: string; to: string; who: string };

export function readFilters(sp: { from?: string; to?: string; who?: string }): Filters {
  let from = isDate(sp.from) ? sp.from! : manilaToday(-6);
  let to = isDate(sp.to) ? sp.to! : manilaToday();
  if (from > to) [from, to] = [to, from];
  return { from, to, who: (sp.who ?? "").replace(/\D/g, "") };
}

/** The Discord account linked to this site user, if any. */
export async function linkedDiscordId(user: User): Promise<string | null> {
  const row = await one<{ discord_id: string | null }>(`SELECT discord_id FROM users WHERE id = $1`, [user.id]);
  return row?.discord_id ?? null;
}

/**
 * Shifts that started between `from` and `to` (Manila days, inclusive).
 * `onlyDiscordId` limits to one chatter (used for members and the chatter filter).
 */
export async function listShifts(f: Filters, onlyDiscordId?: string | null, limit = 1000): Promise<Shift[]> {
  const params: unknown[] = [f.from, f.to, TZ];
  let where = `a.clock_in >= ($1::date)::timestamp AT TIME ZONE $3 AND a.clock_in < ($2::date + 1)::timestamp AT TIME ZONE $3`;
  const who = onlyDiscordId ?? (f.who || null);
  if (who) {
    params.push(who);
    where += ` AND a.discord_id = $${params.length}`;
  }
  params.push(limit);
  return query<Shift>(
    `SELECT a.id, a.discord_id, a.discord_name, a.clock_in, a.clock_out, a.closed_by,
            EXTRACT(EPOCH FROM COALESCE(a.clock_out, now()) - a.clock_in)::int AS seconds,
            u.name AS linked_name
     FROM attendance a LEFT JOIN users u ON u.discord_id = a.discord_id
     WHERE ${where}
     ORDER BY a.clock_in DESC
     LIMIT $${params.length}`,
    params,
  );
}

export async function openShifts(onlyDiscordId?: string | null): Promise<Shift[]> {
  return query<Shift>(
    `SELECT a.id, a.discord_id, a.discord_name, a.clock_in, a.clock_out, a.closed_by,
            EXTRACT(EPOCH FROM now() - a.clock_in)::int AS seconds, u.name AS linked_name
     FROM attendance a LEFT JOIN users u ON u.discord_id = a.discord_id
     WHERE a.clock_out IS NULL ${onlyDiscordId ? "AND a.discord_id = $1" : ""}
     ORDER BY a.clock_in`,
    onlyDiscordId ? [onlyDiscordId] : [],
  );
}

export type Chatter = { discord_id: string; discord_name: string; shifts: number; last_seen: Date; user_id: number | null };

/** Everyone who has ever clocked in, with their latest Discord name and linked site account. */
export async function listChatters(): Promise<Chatter[]> {
  return query<Chatter>(
    `SELECT DISTINCT ON (a.discord_id) a.discord_id, a.discord_name, c.shifts, a.clock_in AS last_seen, u.id AS user_id
     FROM attendance a
     JOIN (SELECT discord_id, COUNT(*)::int AS shifts FROM attendance GROUP BY discord_id) c USING (discord_id)
     LEFT JOIN users u ON u.discord_id = a.discord_id
     ORDER BY a.discord_id, a.clock_in DESC`,
  );
}

export const displayName = (s: Pick<Shift, "discord_name" | "linked_name">) => s.linked_name || s.discord_name;

export function fmtTime(d: Date | string) {
  return new Date(d).toLocaleTimeString("en-PH", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
}
export function fmtDay(d: Date | string) {
  return new Date(d).toLocaleDateString("en-PH", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", year: "numeric" });
}
export function fmtDateTime(d: Date | string) {
  return `${fmtDay(d)}, ${fmtTime(d)}`;
}
/** Value for an <input type="datetime-local"> in Manila time. */
export function toLocalInput(d: Date | string) {
  return new Date(d).toLocaleString("sv-SE", { timeZone: TZ }).slice(0, 16).replace(" ", "T");
}
export function fmtDuration(seconds: number) {
  const m = Math.max(0, Math.floor(seconds / 60));
  const h = Math.floor(m / 60);
  return h ? `${h}h ${String(m % 60).padStart(2, "0")}m` : `${m}m`;
}
export const hours = (seconds: number) => (seconds / 3600).toFixed(2);
