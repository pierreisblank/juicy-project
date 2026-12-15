import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { canOpen, getTool, toolStatus } from "@/lib/tools";

export const dynamic = "force-dynamic";

type Report = { id: string; level: string; title: string; body: string; created_at: Date };

export default async function ToolPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const tool = await getTool(slug);
  if (!tool) notFound();
  if (tool.kind === "payroll") redirect("/payroll");

  const user = await requireUser();
  if (!(await canOpen(user, tool))) {
    return (
      <div className="container auth-box">
        <div className="panel">
          <h2>🔒 {tool.name} is for members</h2>
          <p>{user ? "You don't have access to this tool yet. Ask an admin to give you access." : "Log in to see this tool."}</p>
          {!user && <Link className="btn" href={`/login?next=/tools/${tool.slug}`}>Log in</Link>}
        </div>
      </div>
    );
  }

  const status = toolStatus(tool);
  const reports =
    tool.kind === "bot"
      ? await query<Report>(
          `SELECT id, level, title, body, created_at FROM bot_reports WHERE tool_id = $1 ORDER BY created_at DESC LIMIT 100`,
          [tool.id],
        )
      : [];

  return (
    <div className="container">
      <div className="page-head">
        <h1>{tool.icon} {tool.name}</h1>
        <p>{tool.description}</p>
        <p style={{ marginTop: 12 }}>
          {status && <span className={`status ${status}`}>{status === "online" ? "Online" : "Offline"}</span>}
          {tool.last_seen_at && <span style={{ color: "var(--muted)", marginLeft: 12 }}>Last seen {new Date(tool.last_seen_at).toLocaleString("en-PH", { timeZone: "Asia/Manila" })}</span>}
        </p>
      </div>
      {tool.slug === "clock-bot" && (
        <p style={{ marginBottom: 24 }}><Link className="btn" href="/attendance">Open Chatter Attendance</Link></p>
      )}
      {tool.kind === "link" && tool.url && (
        <a className="btn" href={tool.url} target="_blank" rel="noreferrer">Open {tool.name}</a>
      )}
      {tool.kind === "bot" && (
        <section>
          <h2>Latest reports</h2>
          {reports.length === 0 ? (
            <div className="empty">No reports yet. Once the bot starts sending updates they will show up here.</div>
          ) : (
            <div className="feed">
              {reports.map((r) => (
                <article key={r.id} className={`report ${r.level}`}>
                  <time>{new Date(r.created_at).toLocaleString("en-PH", { timeZone: "Asia/Manila" })}</time>
                  <h4>{r.title}</h4>
                  {r.body && <p>{r.body}</p>}
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
