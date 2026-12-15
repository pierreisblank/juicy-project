import { requireAdmin } from "@/lib/auth";
import { query } from "@/lib/db";
import { listTools } from "@/lib/tools";
import { deleteUser, setAccess, setRole } from "./actions";
import { AdminTabs } from "./AdminTabs";
import { DiscordIdForm, NewUserForm, ResetPasswordForm } from "./forms";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin" };

type Row = { id: number; name: string; username: string; role: string; discord_id: string | null; tool_ids: number[] };

export default async function AdminPage() {
  const me = await requireAdmin();
  const [users, tools] = await Promise.all([
    query<Row>(`
      SELECT u.id, u.name, u.username, u.role, u.discord_id, COALESCE(array_agg(a.tool_id) FILTER (WHERE a.tool_id IS NOT NULL), '{}') AS tool_ids
      FROM users u LEFT JOIN tool_access a ON a.user_id = u.id
      GROUP BY u.id ORDER BY u.role, u.name`),
    listTools(),
  ]);
  const grantable = tools.filter((t) => t.kind !== "payroll" && t.members_only);

  return (
    <div className="container">
      <div className="page-head"><h1>Admin</h1><p>Add members, set roles and choose which tools each member can open.</p></div>
      <AdminTabs active="members" />

      <div className="panel">
        <h2>Add a member</h2>
        <NewUserForm />
      </div>

      <div className="panel">
        <h2>Members</h2>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Name</th><th>Role</th><th>Discord ID</th><th>Tool access</th><th>Password</th><th></th></tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td><strong>{u.name}</strong><br /><span style={{ color: "var(--muted)" }}>@{u.username}</span></td>
                  <td>
                    <form action={setRole} className="row" style={{ gap: 6 }}>
                      <input type="hidden" name="id" value={u.id} />
                      <select name="role" defaultValue={u.role} disabled={u.id === me.id}>
                        <option value="chatter">Chatter</option><option value="member">Member</option><option value="admin">Admin</option>
                      </select>
                      {u.id !== me.id && <button className="btn small ghost">Save</button>}
                    </form>
                  </td>
                  <td><DiscordIdForm id={u.id} discordId={u.discord_id} /></td>
                  <td>
                    {u.role === "admin" ? (
                      <span style={{ color: "var(--muted)" }}>All tools</span>
                    ) : grantable.length === 0 ? (
                      <span style={{ color: "var(--muted)" }}>No members-only tools yet</span>
                    ) : (
                      <form action={setAccess} className="stack" style={{ gap: 6 }}>
                        <input type="hidden" name="user_id" value={u.id} />
                        {grantable.map((t) => (
                          <label key={t.id} className="inline">
                            <input type="checkbox" name="tool" value={t.id} defaultChecked={u.tool_ids.includes(t.id)} /> {t.icon} {t.name}
                          </label>
                        ))}
                        <div><button className="btn small ghost">Save access</button></div>
                      </form>
                    )}
                  </td>
                  <td><ResetPasswordForm id={u.id} /></td>
                  <td>
                    {u.id !== me.id && (
                      <form action={deleteUser}>
                        <input type="hidden" name="id" value={u.id} />
                        <button className="linkbtn">Remove</button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
