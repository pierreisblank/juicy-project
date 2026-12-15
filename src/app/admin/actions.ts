"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { hashPassword, requireAdmin } from "@/lib/auth";
import { pool, query } from "@/lib/db";
import { hashKey, newBotKey, slugify } from "@/lib/tools";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

// ---------- Members ----------

const NewUser = z.object({
  name: z.string().min(1, "Name is required"),
  username: z.string().regex(/^[a-z0-9._-]{2,32}$/, "Username: 2–32 letters, numbers, dots, dashes or underscores"),
  password: z.string().min(6, "Password needs at least 6 characters"),
  role: z.enum(["admin", "member", "chatter"]),
  discord_id: z.string().regex(/^(\d{17,20})?$/, "Discord ID is the 17–20 digit number from Discord (right-click the person → Copy User ID)"),
});

export async function createUser(_prev: unknown, fd: FormData) {
  await requireAdmin();
  // Sent back on errors so the form keeps what was typed.
  const values = { name: str(fd, "name"), username: str(fd, "username"), password: str(fd, "password"), role: str(fd, "role"), discord_id: str(fd, "discord_id"), shift_id: str(fd, "shift_id") };
  const parsed = NewUser.safeParse({
    name: str(fd, "name"), username: str(fd, "username").toLowerCase(), password: str(fd, "password"), role: str(fd, "role"),
    discord_id: str(fd, "discord_id").replace(/\s/g, ""),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  const { name, username, password, role, discord_id } = parsed.data;
  if (role === "chatter" && !discord_id) return { error: "Chatters need a Discord ID so they can clock in.", values };
  try {
    const [row] = await query<{ id: number }>(
      `INSERT INTO users (name, username, password_hash, role, discord_id) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
      [name, username, await hashPassword(password), role, discord_id || null],
    );
    const shiftId = Number(fd.get("shift_id")) || 0;
    if (shiftId) await query(`INSERT INTO schedule_chatters (user_id, shift_id) SELECT $1, id FROM schedule_shifts WHERE id = $2`, [row.id, shiftId]);
  } catch (e: unknown) {
    const err = e as { code?: string; constraint?: string };
    if (err.code === "23505") return { error: err.constraint?.includes("discord") ? "That Discord ID already belongs to another member." : "That username is taken.", values };
    throw e;
  }
  revalidatePath("/admin");
  return { ok: `Added ${name}.` };
}

/** Save everything on one member row: role, Discord ID, tool access and (optionally) a new password. */
export async function updateMember(_prev: unknown, fd: FormData) {
  const me = await requireAdmin();
  const id = Number(fd.get("id"));
  if (!id) return { error: "Missing member." };
  const r = str(fd, "role");
  let role = r === "admin" || r === "chatter" ? r : "member";
  if (id === me.id) role = "admin"; // don't lock yourself out
  const discordId = str(fd, "discord_id").replace(/\s/g, "");
  if (discordId && !/^\d{17,20}$/.test(discordId)) return { error: "Discord ID should be 17–20 digits." };
  if (role === "chatter" && !discordId) return { error: "Chatters need a Discord ID." };
  const password = str(fd, "password");
  if (password && password.length < 6) return { error: "Password needs 6+ characters." };
  const toolIds = fd.getAll("tool").map(Number).filter(Boolean);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`UPDATE users SET role = $1, discord_id = $2 WHERE id = $3`, [role, discordId || null, id]);
    if (password) await client.query(`UPDATE users SET password_hash = $1 WHERE id = $2`, [await hashPassword(password), id]);
    if (fd.get("shift_shown")) {
      const shiftId = Number(fd.get("shift_id")) || 0;
      if (shiftId) {
        await client.query(
          `INSERT INTO schedule_chatters (user_id, shift_id) SELECT $1, id FROM schedule_shifts WHERE id = $2
           ON CONFLICT (user_id) DO UPDATE SET shift_id = EXCLUDED.shift_id`,
          [id, shiftId],
        );
      } else {
        await client.query(`DELETE FROM schedule_chatters WHERE user_id = $1`, [id]);
      }
    }
    if (fd.get("tools_shown")) {
      await client.query(`DELETE FROM tool_access WHERE user_id = $1`, [id]);
      for (const t of toolIds) await client.query(`INSERT INTO tool_access (user_id, tool_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [id, t]);
    }
    await client.query("COMMIT");
  } catch (e: unknown) {
    await client.query("ROLLBACK");
    if ((e as { code?: string }).code === "23505") return { error: "Another member already has that Discord ID." };
    throw e;
  } finally {
    client.release();
  }
  revalidatePath("/admin");
  revalidatePath("/attendance");
  revalidatePath("/schedule");
  return { ok: password ? "Saved. Password changed." : "Saved." };
}

export async function deleteUser(fd: FormData) {
  const me = await requireAdmin();
  const id = Number(fd.get("id"));
  if (id === me.id) return;
  await query(`DELETE FROM users WHERE id = $1`, [id]);
  revalidatePath("/admin");
}

// ---------- Tools ----------

const ToolInput = z.object({
  name: z.string().min(1, "Name is required").max(60),
  description: z.string().max(300),
  icon: z.string().max(8),
  kind: z.enum(["bot", "link"]),
  url: z.string().url("Enter a full link, starting with https://").or(z.literal("")),
  members_only: z.boolean(),
});

function readTool(fd: FormData) {
  return ToolInput.safeParse({
    name: str(fd, "name"),
    description: str(fd, "description"),
    icon: str(fd, "icon") || "🤖",
    kind: str(fd, "kind") || "bot",
    url: str(fd, "url"),
    members_only: fd.get("members_only") === "on",
  });
}

export async function createTool(_prev: unknown, fd: FormData) {
  await requireAdmin();
  const parsed = readTool(fd);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const t = parsed.data;
  const slug = slugify(t.name) || `tool-${Date.now()}`;
  const key = t.kind === "bot" ? newBotKey() : null;
  try {
    await query(
      `INSERT INTO tools (slug, name, description, icon, kind, url, members_only, api_key_hash) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [slug, t.name, t.description, t.icon, t.kind, t.url || null, t.members_only, key ? hashKey(key) : null],
    );
  } catch (e: unknown) {
    if ((e as { code?: string }).code === "23505") return { error: "A tool with that name already exists." };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: `Added ${t.name}.`, key, slug };
}

export async function updateTool(_prev: unknown, fd: FormData) {
  await requireAdmin();
  const id = Number(fd.get("id"));
  const parsed = readTool(fd);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const t = parsed.data;
  await query(
    `UPDATE tools SET name=$1, description=$2, icon=$3, url=$4, members_only=$5 WHERE id=$6 AND kind <> 'payroll'`,
    [t.name, t.description, t.icon, t.url || null, t.members_only, id],
  );
  revalidatePath("/", "layout");
  return { ok: "Saved." };
}

export async function rotateKey(_prev: unknown, fd: FormData) {
  await requireAdmin();
  const id = Number(fd.get("id"));
  const key = newBotKey();
  await query(`UPDATE tools SET api_key_hash = $1 WHERE id = $2 AND kind = 'bot'`, [hashKey(key), id]);
  revalidatePath("/admin/tools");
  return { key };
}

export async function deleteTool(fd: FormData) {
  await requireAdmin();
  await query(`DELETE FROM tools WHERE id = $1 AND kind <> 'payroll'`, [Number(fd.get("id"))]);
  revalidatePath("/", "layout");
}
