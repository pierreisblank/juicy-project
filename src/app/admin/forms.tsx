"use client";

import { useActionState } from "react";
import { createTool, createUser, resetPassword, rotateKey, setDiscordId, updateTool } from "./actions";

type State = { error?: string; ok?: string; key?: string | null; slug?: string; values?: Record<string, string> } | undefined;

function Msg({ s }: { s: State }) {
  if (!s) return null;
  return (
    <>
      {s.error && <p className="error">{s.error}</p>}
      {s.ok && <p style={{ margin: 0, color: "var(--ok)" }}>{s.ok}</p>}
      {s.key && <KeyNotice k={s.key} />}
    </>
  );
}

export function KeyNotice({ k }: { k: string }) {
  return (
    <div className="notice">
      <strong>Bot key (shown only once, copy it now):</strong>
      <br />
      <code>{k}</code>
      <br />
      Put it in the bot&apos;s settings as <code>JM_BOT_KEY</code>.
    </div>
  );
}

export function NewUserForm() {
  const [s, action, pending] = useActionState(createUser as (p: State, f: FormData) => Promise<State>, undefined);
  const v = s?.values ?? {};
  return (
    <form action={action} className="stack">
      <div className="row" key={JSON.stringify(v)}>
        <label>Name<input name="name" defaultValue={v.name} required /></label>
        <label>Username<input name="username" defaultValue={v.username} required autoCapitalize="none" pattern="[A-Za-z0-9._-]{2,32}" title="2–32 letters, numbers, dots, dashes or underscores" /></label>
        <label>Temporary password<input name="password" type="text" defaultValue={v.password} minLength={6} required /></label>
        <label style={{ flex: "0 0 140px" }}>Role
          <select name="role" defaultValue={v.role || "chatter"}><option value="chatter">Chatter</option><option value="member">Member</option><option value="admin">Admin</option></select>
        </label>
        <label>Discord ID (chatters)<input name="discord_id" defaultValue={v.discord_id} inputMode="numeric" pattern="[0-9]{17,20}" placeholder="e.g. 123456789012345678" title="17–20 digit Discord user ID" /></label>
        <button className="btn" disabled={pending}>Add member</button>
      </div>
      <p style={{ margin: 0, fontSize: ".85rem", color: "var(--muted)" }}>
        Chatters need a Discord ID: only accounts with one can use /clockin and /clockout. To get it: in Discord turn on Settings → Advanced → Developer Mode, then right-click the person → Copy User ID.
      </p>
      <Msg s={s} />
    </form>
  );
}

export function ResetPasswordForm({ id }: { id: number }) {
  const [s, action, pending] = useActionState(resetPassword as (p: State, f: FormData) => Promise<State>, undefined);
  return (
    <form action={action} className="row" style={{ alignItems: "center" }}>
      <input type="hidden" name="id" value={id} />
      <input name="password" placeholder="New password" minLength={6} style={{ width: 150 }} required />
      <button className="btn small ghost" disabled={pending}>Set</button>
      {s?.error && <span className="error">{s.error}</span>}
      {s?.ok && <span style={{ color: "var(--ok)" }}>{s.ok}</span>}
    </form>
  );
}

export function NewToolForm() {
  const [s, action, pending] = useActionState(createTool as (p: State, f: FormData) => Promise<State>, undefined);
  return (
    <form action={action} className="stack">
      <div className="row">
        <label style={{ flex: "0 0 80px" }}>Icon<input name="icon" defaultValue="🤖" maxLength={8} /></label>
        <label>Name<input name="name" required placeholder="e.g. Sales Bot" /></label>
        <label style={{ flex: "0 0 160px" }}>Type
          <select name="kind" defaultValue="bot"><option value="bot">Discord bot</option><option value="link">Link to another site</option></select>
        </label>
      </div>
      <label>Description<input name="description" maxLength={300} placeholder="What does it do?" /></label>
      <label>Link (only for the link type)<input name="url" type="url" placeholder="https://" /></label>
      <label className="inline"><input type="checkbox" name="members_only" defaultChecked /> Members only (only people you give access can open it)</label>
      <div><button className="btn" disabled={pending}>Add tool</button></div>
      <Msg s={s} />
    </form>
  );
}

type ToolRow = { id: number; name: string; description: string; icon: string; kind: string; url: string | null; members_only: boolean };

export function EditToolForm({ tool }: { tool: ToolRow }) {
  const [s, action, pending] = useActionState(updateTool as (p: State, f: FormData) => Promise<State>, undefined);
  return (
    <form action={action} className="stack">
      <input type="hidden" name="id" value={tool.id} />
      <input type="hidden" name="kind" value={tool.kind} />
      <div className="row">
        <label style={{ flex: "0 0 80px" }}>Icon<input name="icon" defaultValue={tool.icon} maxLength={8} /></label>
        <label>Name<input name="name" defaultValue={tool.name} required /></label>
      </div>
      <label>Description<input name="description" defaultValue={tool.description} maxLength={300} /></label>
      {tool.kind === "link" && <label>Link<input name="url" type="url" defaultValue={tool.url ?? ""} /></label>}
      <label className="inline"><input type="checkbox" name="members_only" defaultChecked={tool.members_only} /> Members only</label>
      <div><button className="btn small" disabled={pending}>Save</button></div>
      <Msg s={s} />
    </form>
  );
}

export function RotateKeyForm({ id, hasKey }: { id: number; hasKey: boolean }) {
  const [s, action, pending] = useActionState(rotateKey as (p: State, f: FormData) => Promise<State>, undefined);
  return (
    <form action={action} className="stack">
      <input type="hidden" name="id" value={id} />
      <div><button className="btn small ghost" disabled={pending}>{hasKey ? "Make a new bot key (old one stops working)" : "Make a bot key"}</button></div>
      {s?.key && <KeyNotice k={s.key} />}
    </form>
  );
}

export function DiscordIdForm({ id, discordId }: { id: number; discordId: string | null }) {
  const [s, action, pending] = useActionState(setDiscordId as (p: State, f: FormData) => Promise<State>, undefined);
  return (
    <form action={action} className="row" style={{ alignItems: "center", gap: 6 }}>
      <input type="hidden" name="id" value={id} />
      <input name="discord_id" defaultValue={discordId ?? ""} inputMode="numeric" placeholder="Not set" style={{ width: 190 }} />
      <button className="btn small ghost" disabled={pending}>Save</button>
      {s?.error && <span className="error">{s.error}</span>}
      {s?.ok && <span style={{ color: "var(--ok)" }}>{s.ok}</span>}
    </form>
  );
}
