import { ToolsGrid } from "@/components/ToolsGrid";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tools" };

export default function ToolsPage() {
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
