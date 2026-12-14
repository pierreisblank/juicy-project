import { requireAdmin } from "@/lib/auth";
import { listTools, toolStatus } from "@/lib/tools";
import { deleteTool } from "../actions";
import { AdminTabs } from "../AdminTabs";
import { EditToolForm, NewToolForm, RotateKeyForm } from "../forms";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tools & bots" };

export default async function AdminToolsPage() {
  await requireAdmin();
  const tools = (await listTools()).filter((t) => t.kind !== "payroll");
  return (
    <div className="container">
      <div className="page-head"><h1>Admin</h1><p>Add Discord bots or links. Each bot gets a secret key it uses to send reports here.</p></div>
      <AdminTabs active="tools" />

      <div className="panel">
        <h2>Add a tool</h2>
        <NewToolForm />
      </div>

      {tools.map((t) => {
        const status = toolStatus(t);
        return (
          <div className="panel" key={t.id}>
            <h2>
              {t.icon} {t.name}{" "}
              {status && <span className={`status ${status}`} style={{ fontSize: ".85rem", marginLeft: 8 }}>{status === "online" ? "Online" : "Offline"}</span>}
            </h2>
            <EditToolForm tool={t} />
            {t.kind === "bot" && (
              <div style={{ marginTop: 16 }}>
                <p style={{ margin: "0 0 8px", color: "var(--muted)", fontSize: ".9rem" }}>
                  Bot ID: <code>{t.slug}</code>. Reports go to <code>POST /api/bots/report</code> with the key as a Bearer token. See BOTS.md in the repo.
                </p>
                <RotateKeyForm id={t.id} hasKey={t.has_key} />
              </div>
            )}
            <form action={deleteTool} style={{ marginTop: 16 }}>
              <input type="hidden" name="id" value={t.id} />
              <button className="linkbtn">Delete this tool and its reports</button>
            </form>
          </div>
        );
      })}
    </div>
  );
}
