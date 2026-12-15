import { requireAdmin } from "@/lib/auth";
import { query } from "@/lib/db";
import { listTools } from "@/lib/tools";
import { AdminTabs } from "./AdminTabs";
import { MemberRow, NewUserForm } from "./forms";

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
            <thead><tr><th>Name</th><th>Role</th><th>Discord ID</th><th>Tool access</th><th>Password</th><th></th><th></th></tr></thead>
            <tbody>
              {users.map((u) => (
                <MemberRow key={u.id} user={u} tools={grantable} isMe={u.id === me.id} />
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
