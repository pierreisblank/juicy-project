"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { query } from "@/lib/db";
import { TZ } from "@/lib/attendance";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const back = (fd: FormData) => {
  const to = str(fd, "back");
  return to.startsWith("/attendance") ? to : "/attendance";
};

/** Clock someone out now (for chatters who forgot to /clockout). */
export async function closeShift(fd: FormData) {
  await requireAdmin();
  await query(`UPDATE attendance SET clock_out = now(), closed_by = 'admin' WHERE id = $1 AND clock_out IS NULL`, [str(fd, "id")]);
  revalidatePath("/attendance");
  redirect(back(fd));
}

/** Fix the times of a shift. Times are entered in Manila time. */
export async function editShift(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  const clockIn = str(fd, "clock_in");
  const clockOut = str(fd, "clock_out");
  const dt = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
  if (!dt.test(clockIn) || (clockOut && !dt.test(clockOut)) || (clockOut && clockOut < clockIn)) {
    redirect(back(fd) + (back(fd).includes("?") ? "&" : "?") + "error=times");
  }
  await query(
    `UPDATE attendance
     SET clock_in = $2::timestamp AT TIME ZONE $4,
         clock_out = CASE WHEN $3 = '' THEN NULL ELSE $3::timestamp AT TIME ZONE $4 END,
         closed_by = CASE WHEN $3 = '' THEN NULL ELSE COALESCE(closed_by, 'admin') END
     WHERE id = $1`,
    [id, clockIn, clockOut, TZ],
  );
  revalidatePath("/attendance");
  redirect(back(fd));
}

export async function deleteShift(fd: FormData) {
  await requireAdmin();
  await query(`DELETE FROM attendance WHERE id = $1`, [str(fd, "id")]);
  revalidatePath("/attendance");
  redirect(back(fd));
}

/** Link a Discord account to a site member so they can see their own attendance. */
export async function linkChatter(fd: FormData) {
  await requireAdmin();
  const discordId = str(fd, "discord_id").replace(/\D/g, "");
  const userId = Number(fd.get("user_id")) || null;
  if (!discordId) return;
  await query(`UPDATE users SET discord_id = NULL WHERE discord_id = $1`, [discordId]);
  if (userId) await query(`UPDATE users SET discord_id = $1 WHERE id = $2`, [discordId, userId]);
  revalidatePath("/attendance");
}
