import { currentUser } from "@/lib/auth";
import { accessibleToolIds, listTools } from "@/lib/tools";
import { ToolCard } from "./ToolCard";

export async function ToolsGrid() {
  const user = await currentUser();
  const [tools, ids] = await Promise.all([listTools(), accessibleToolIds(user)]);
  const visible = tools.filter((t) => t.kind !== "payroll" || user?.role === "admin");
  if (visible.length === 0) {
    return <div className="empty">No tools yet. An admin can add them from the Admin page.</div>;
  }
  return (
    <div className="grid">
      {visible.map((t) => {
        const open = ids === "all" || !t.members_only || ids.has(t.id);
        return <ToolCard key={t.id} tool={t} locked={t.members_only && !open} />;
      })}
    </div>
  );
}
