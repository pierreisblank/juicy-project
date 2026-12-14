import "server-only";
import { createHash, randomBytes } from "crypto";
import { query, one } from "./db";
import type { User } from "./auth";

export type Tool = {
  id: number;
  slug: string;
  name: string;
  description: string;
  icon: string;
  kind: "bot" | "payroll" | "link";
  url: string | null;
  members_only: boolean;
  last_seen_at: Date | null;
  has_key: boolean;
};

const COLS = `id, slug, name, description, icon, kind, url, members_only, last_seen_at, (api_key_hash IS NOT NULL) AS has_key`;

/** A bot counts as online if it reported or sent a heartbeat in the last 5 minutes. */
export const ONLINE_WINDOW_MS = 5 * 60 * 1000;

export function toolStatus(t: Pick<Tool, "kind" | "last_seen_at">): "online" | "offline" | null {
  if (t.kind !== "bot") return null;
  if (!t.last_seen_at) return "offline";
  return Date.now() - new Date(t.last_seen_at).getTime() < ONLINE_WINDOW_MS ? "online" : "offline";
}

export async function listTools(): Promise<Tool[]> {
  return query<Tool>(`SELECT ${COLS} FROM tools ORDER BY name`);
}

export async function getTool(slug: string): Promise<Tool | null> {
  return one<Tool>(`SELECT ${COLS} FROM tools WHERE slug = $1`, [slug]);
}

/** Tool ids a member was given access to. Admins can open everything. */
export async function accessibleToolIds(user: User | null): Promise<Set<number> | "all"> {
  if (!user) return new Set();
  if (user.role === "admin") return "all";
  const rows = await query<{ tool_id: number }>(`SELECT tool_id FROM tool_access WHERE user_id = $1`, [user.id]);
  return new Set(rows.map((r) => r.tool_id));
}

export async function canOpen(user: User | null, tool: Tool): Promise<boolean> {
  if (tool.kind === "payroll") return user?.role === "admin";
  if (!tool.members_only) return true;
  const ids = await accessibleToolIds(user);
  return ids === "all" || ids.has(tool.id);
}

export function hashKey(key: string) {
  return createHash("sha256").update(key).digest("hex");
}

export function newBotKey() {
  return "jm_" + randomBytes(24).toString("base64url");
}

export async function toolFromKey(key: string): Promise<Pick<Tool, "id" | "slug" | "name"> | null> {
  if (!key.startsWith("jm_")) return null;
  return one(`SELECT id, slug, name FROM tools WHERE api_key_hash = $1 AND kind = 'bot'`, [hashKey(key)]);
}

export function slugify(s: string) {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}
