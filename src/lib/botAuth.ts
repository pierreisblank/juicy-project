import "server-only";
import { toolFromKey } from "./tools";

export async function botFromRequest(req: Request) {
  const header = req.headers.get("authorization") ?? "";
  const key = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!key) return null;
  return toolFromKey(key);
}

export const unauthorized = () => Response.json({ error: "Missing or wrong bot key" }, { status: 401 });
