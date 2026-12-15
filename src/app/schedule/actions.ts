"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { pool, query } from "@/lib/db";
import { COLORS } from "@/lib/schedule";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const num = (fd: FormData, k: string) => Number(fd.get(k)) || 0;
const back = (fd: FormData) => {
  const to = str(fd, "back");
  return to.startsWith("/schedule") ? to : "/schedule";
};
const done = (fd: FormData, extra = "") => {
  revalidatePath("/schedule");
  revalidatePath("/");
  const to = back(fd);
  redirect(extra ? to + (to.includes("?") ? "&" : "?") + extra : to);
};
const color = (fd: FormData) => {
  const c = str(fd, "color");
  return (COLORS as readonly string[]).includes(c) ? c : "red";
};

export async function addShift(fd: FormData) {
  await requireAdmin();
  const name = str(fd, "name").slice(0, 60);
  if (name) await query(`INSERT INTO schedule_shifts (name, sort) SELECT $1, COALESCE(MAX(sort), 0) + 1 FROM schedule_shifts`, [name]);
  done(fd);
}

export async function updateShift(fd: FormData) {
  await requireAdmin();
  const name = str(fd, "name").slice(0, 60);
  if (name) await query(`UPDATE schedule_shifts SET name = $2, sort = $3 WHERE id = $1`, [num(fd, "id"), name, num(fd, "sort")]);
  done(fd);
}

export async function deleteShift(fd: FormData) {
  await requireAdmin();
  await query(`DELETE FROM schedule_shifts WHERE id = $1`, [num(fd, "id")]);
  done(fd);
}

export async function addAccount(fd: FormData) {
  await requireAdmin();
  const name = str(fd, "name").slice(0, 60);
  if (!name) return done(fd);
  const rows = await query(`INSERT INTO creator_accounts (name, color) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING RETURNING id`, [name, color(fd)]);
  done(fd, rows.length ? "" : "error=dupe");
}

export async function updateAccount(fd: FormData) {
  await requireAdmin();
  const name = str(fd, "name").slice(0, 60);
  if (!name) return done(fd);
  try {
    await query(`UPDATE creator_accounts SET name = $2, color = $3, active = $4 WHERE id = $1`, [num(fd, "id"), name, color(fd), fd.get("active") === "on"]);
  } catch {
    return done(fd, "error=dupe");
  }
  done(fd);
}

export async function deleteAccount(fd: FormData) {
  await requireAdmin();
  await query(`DELETE FROM creator_accounts WHERE id = $1`, [num(fd, "id")]);
  done(fd);
}

/** Put a member on the schedule (or move them to another shift). */
export async function addChatter(fd: FormData) {
  await requireAdmin();
  const userId = num(fd, "user_id");
  const shiftId = num(fd, "shift_id");
  if (userId && shiftId) {
    await query(
      `INSERT INTO schedule_chatters (user_id, shift_id) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET shift_id = EXCLUDED.shift_id`,
      [userId, shiftId],
    );
    revalidatePath("/schedule");
    redirect(`/schedule?edit=${userId}`);
  }
  done(fd);
}

export async function removeChatter(fd: FormData) {
  await requireAdmin();
  await query(`DELETE FROM schedule_chatters WHERE user_id = $1`, [num(fd, "user_id")]);
  redirect("/schedule?view=setup");
}

/** Save one chatter's whole week: shift, note and the accounts ticked for each day. */
export async function saveWeek(fd: FormData) {
  await requireAdmin();
  const userId = num(fd, "user_id");
  const shiftId = num(fd, "shift_id");
  if (!userId || !shiftId) return done(fd);
  const picks = fd
    .getAll("slot")
    .map((v) => /^([0-6]):(\d+)$/.exec(String(v)))
    .filter((m): m is RegExpExecArray => !!m)
    .map((m) => [Number(m[1]), Number(m[2])] as const);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO schedule_chatters (user_id, shift_id, note) VALUES ($1, $2, $3)
       ON CONFLICT (user_id) DO UPDATE SET shift_id = EXCLUDED.shift_id, note = EXCLUDED.note`,
      [userId, shiftId, str(fd, "note").slice(0, 40) || null],
    );
    await client.query(`DELETE FROM schedule_slots WHERE user_id = $1`, [userId]);
    if (picks.length) {
      await client.query(
        `INSERT INTO schedule_slots (user_id, day, account_id)
         SELECT $1, d, a FROM unnest($2::int[], $3::int[]) AS t(d, a)
         WHERE a IN (SELECT id FROM creator_accounts) ON CONFLICT DO NOTHING`,
        [userId, picks.map((p) => p[0]), picks.map((p) => p[1])],
      );
    }
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
  done(fd, "saved=1");
}
