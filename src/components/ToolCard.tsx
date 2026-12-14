import Link from "next/link";
import { toolStatus, type Tool } from "@/lib/tools";

export function ToolCard({ tool, locked }: { tool: Tool; locked: boolean }) {
  const status = toolStatus(tool);
  const href = tool.kind === "payroll" ? "/payroll" : `/tools/${tool.slug}`;
  return (
    <Link href={href} className="card">
      <span className="icon" aria-hidden>{tool.icon}</span>
      <h3>{tool.name}</h3>
      <p>{tool.description || "No description yet."}</p>
      <div className="meta">
        {status ? <span className={`status ${status}`}>{status === "online" ? "Online" : "Offline"}</span> : <span>{tool.kind === "payroll" ? "Admin tool" : "Link"}</span>}
        {locked && <span title="Members only">🔒 Members only</span>}
      </div>
    </Link>
  );
}
