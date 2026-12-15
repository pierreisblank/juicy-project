"use client";

import { startTransition, useActionState, useState } from "react";
import { createTool, createUser, deleteUser, rotateKey, updateMember, updateTool } from "./actions";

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

type ShiftOpt = { id: number; name: string };

export function NewUserForm({ shifts }: { shifts: ShiftOpt[] }) {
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
        {shifts.length > 0 && (
          <label style={{ flex: "0 0 170px" }}>Shift (chatters)
            <select name="shift_id" defaultValue={v.shift_id ?? ""}>
              <option value="">Not on schedule</option>
              {shifts.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>
        )}
        <button className="btn" disabled={pending}>Add member</button>
      </div>
      <p style={{ margin: 0, fontSize: ".85rem", color: "var(--muted)" }}>
        Chatters need a Discord ID: only accounts with one can use /clockin and /clockout. To get it: in Discord turn on Settings → Advanced → Developer Mode, then right-click the person → Copy User ID.
      </p>
      <Msg s={s} />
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

type MemberRowProps = {
  user: { id: number; name: string; username: string; role: string; discord_id: string | null; shift_id: number | null; tool_ids: number[] };
  tools: { id: number; name: string; icon: string }[];
  isMe: boolean;
  shifts: ShiftOpt[];
};

/** One member per row with a single Save, which only appears once something on the row changes. */
export function MemberRow({ user: u, tools, isMe, shifts }: MemberRowProps) {
  const [s, action, pending] = useActionState(updateMember as (p: State, f: FormData) => Promise<State>, undefined);
  const [dirty, setDirty] = useState(false);
  const [role, setRole] = useState(u.role);
  const [picked, setPicked] = useState<number[]>(u.tool_ids);
  const [shift, setShift] = useState(u.shift_id ? String(u.shift_id) : "");
  const [shownStamp, setShownStamp] = useState(s);
  if (s !== shownStamp) {
    // A save finished: start fresh unless it failed.
    setShownStamp(s);
    if (s?.ok) {
      setDirty(false);
      const pw = document.querySelector<HTMLInputElement>(`input[form="member-${u.id}"][name="password"]`);
      if (pw) pw.value = "";
    }
  }
  const f = `member-${u.id}`;
  const change = () => setDirty(true);
  const toolLabel =
    picked.length === 0 ? "No tools" : picked.length === 1 ? tools.find((t) => t.id === picked[0])?.name ?? "1 tool" : `${picked.length} tools`;

  return (
    <tr>
      <td><strong>{u.name}</strong><br /><span style={{ color: "var(--muted)" }}>@{u.username}</span></td>
      <td>
        <select form={f} name="role" value={role} disabled={isMe} onChange={(e) => { setRole(e.target.value); change(); }}>
          <option value="chatter">Chatter</option><option value="member">Member</option><option value="admin">Admin</option>
        </select>
        {isMe && <input form={f} type="hidden" name="role" value="admin" />}
      </td>
      <td>
        <input form={f} name="discord_id" defaultValue={u.discord_id ?? ""} inputMode="numeric" placeholder={role === "chatter" ? "Required" : "Not set"} onChange={change} style={{ width: 190 }} />
      </td>
      <td>
        {shifts.length === 0 ? (
          <span style={{ color: "var(--muted)" }}>No shifts yet</span>
        ) : role === "chatter" || u.shift_id ? (
          <>
            <input form={f} type="hidden" name="shift_shown" value="1" />
            <select form={f} name="shift_id" value={shift} onChange={(e) => { setShift(e.target.value); change(); }}>
              <option value="">Not on schedule</option>
              {shifts.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </>
        ) : (
          <span style={{ color: "var(--muted)" }}>—</span>
        )}
      </td>
      <td>
        {role === "admin" ? (
          <span style={{ color: "var(--muted)" }}>All tools</span>
        ) : tools.length === 0 ? (
          <span style={{ color: "var(--muted)" }}>No members-only tools yet</span>
        ) : (
          <details className="dropdown">
            <summary>{toolLabel}</summary>
            <div className="dropdown-menu">
              <input form={f} type="hidden" name="tools_shown" value="1" />
              {tools.map((t) => (
                <label key={t.id} className="inline">
                  <input
                    form={f} type="checkbox" name="tool" value={t.id} defaultChecked={u.tool_ids.includes(t.id)}
                    onChange={(e) => { setPicked((p) => (e.target.checked ? [...p, t.id] : p.filter((x) => x !== t.id))); change(); }}
                  /> {t.icon} {t.name}
                </label>
              ))}
            </div>
          </details>
        )}
      </td>
      <td>
        <input form={f} name="password" placeholder="New password" minLength={6} autoComplete="new-password" onChange={change} style={{ width: 150 }} />
      </td>
      <td style={{ whiteSpace: "nowrap" }}>
        <form
          id={f}
          style={{ display: "inline" }}
          onSubmit={(e) => {
            // Submit without the automatic form reset, so the row keeps showing what was just saved.
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            startTransition(() => action(fd));
          }}
        >
          <input type="hidden" name="id" value={u.id} />
          <button className="btn small" disabled={pending || !dirty} style={{ visibility: dirty || pending ? "visible" : "hidden" }}>{pending ? "Saving…" : "Save"}</button>
        </form>
        {s?.error && <div className="error" style={{ marginTop: 6, whiteSpace: "normal", maxWidth: 200 }}>{s.error}</div>}
        {s?.ok && !dirty && <div style={{ marginTop: 6, color: "var(--ok)", fontSize: ".85rem" }}>{s.ok}</div>}
      </td>
      <td>
        {!isMe && (
          <form action={deleteUser} onSubmit={(e) => { if (!confirm(`Remove ${u.name} (@${u.username})? This can't be undone.`)) e.preventDefault(); }}>
            <input type="hidden" name="id" value={u.id} />
            <button className="icon-x" title={`Remove ${u.name}`} aria-label={`Remove ${u.name}`}>×</button>
          </form>
        )}
      </td>
    </tr>
  );
}
