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
  const values = { name: str(fd, "name"), username: str(fd, "username"), password: str(fd, "password"), role: str(fd, "role"), discord_id: str(fd, "discord_id") };
  const parsed = NewUser.safeParse({
    name: str(fd, "name"), username: str(fd, "username").toLowerCase(), password: str(fd, "password"), role: str(fd, "role"),
    discord_id: str(fd, "discord_id").replace(/\s/g, ""),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  const { name, username, password, role, discord_id } = parsed.data;
  if (role === "chatter" && !discord_id) return { error: "Chatters need a Discord ID so they can clock in.", values };
  try {
    await query(`INSERT INTO users (name, username, password_hash, role, discord_id) VALUES ($1,$2,$3,$4,$5)`, [name, username, await hashPassword(password), role, discord_id || null]);
  } catch (e: unknown) {
    const err = e as { code?: string; constraint?: string };
    if (err.code === "23505") return { error: err.constraint?.includes("discord") ? "That Discord ID already belongs to another member." : "That username is taken.", values };
    throw e;
  }
  revalidatePath("/admin");
  return { ok: `Added ${name}.` };
}

export async function setRole(fd: FormData) {
  const me = await requireAdmin();
  const id = Number(fd.get("id"));
  const r = str(fd, "role");
  const role = r === "admin" || r === "chatter" ? r : "member";
  if (id === me.id && role !== "admin") return; // don't lock yourself out
  await query(`UPDATE users SET role = $1 WHERE id = $2`, [role, id]);
  revalidatePath("/admin");
}

export async function resetPassword(_prev: unknown, fd: FormData) {
  await requireAdmin();
  const id = Number(fd.get("id"));
  const password = str(fd, "password");
  if (password.length < 6) return { error: "At least 6 characters." };
  await query(`UPDATE users SET password_hash = $1 WHERE id = $2`, [await hashPassword(password), id]);
  return { ok: "Password changed." };
}

/** Set or clear a member's Discord ID. Only members with a Discord ID can use the clock-in bot. */
export async function setDiscordId(_prev: unknown, fd: FormData) {
  await requireAdmin();
  const id = Number(fd.get("id"));
  const discordId = str(fd, "discord_id").replace(/\s/g, "");
  if (discordId && !/^\d{17,20}$/.test(discordId)) return { error: "Use the 17–20 digit Discord user ID." };
  try {
    await query(`UPDATE users SET discord_id = $1 WHERE id = $2`, [discordId || null, id]);
  } catch (e: unknown) {
    if ((e as { code?: string }).code === "23505") return { error: "Another member already has that ID." };
    throw e;
  }
  revalidatePath("/admin");
  revalidatePath("/attendance");
  return { ok: discordId ? "Saved." : "Removed." };
}

export async function deleteUser(fd: FormData) {
  const me = await requireAdmin();
  const id = Number(fd.get("id"));
  if (id === me.id) return;
  await query(`DELETE FROM users WHERE id = $1`, [id]);
  revalidatePath("/admin");
}

export async function setAccess(fd: FormData) {
  await requireAdmin();
  const userId = Number(fd.get("user_id"));
  const toolIds = fd.getAll("tool").map(Number).filter(Boolean);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`DELETE FROM tool_access WHERE user_id = $1`, [userId]);
    for (const t of toolIds) await client.query(`INSERT INTO tool_access (user_id, tool_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [userId, t]);
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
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
