import { requireUser } from "@/lib/auth";
import { ToolsGrid } from "@/components/ToolsGrid";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tools" };

export default async function ToolsPage() {
  await requireUser();
  return (
    <div className="container">
      <div className="page-head">
        <h1>Tools</h1>
        <p>Everything that runs under Juicy Management.</p>
      </div>
      <ToolsGrid />
    </div>
  );
}
