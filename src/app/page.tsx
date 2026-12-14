import Link from "next/link";
import { ToolsGrid } from "@/components/ToolsGrid";

export const dynamic = "force-dynamic";

export default function Home() {
  return (
    <>
      <section className="hero">
        <div className="container">
          <h1>Juicy Management</h1>
          <p>One place for our Discord bots, their live reports, and payroll. Log in to see the tools you have access to.</p>
          <div className="actions">
            <Link href="/tools" className="btn">Get started</Link>
            <Link href="/about" className="btn ghost">Learn more</Link>
          </div>
        </div>
      </section>
      <section className="block">
        <div className="container">
          <h2>Tools</h2>
          <p className="lead">Bots report here automatically. Locked tools are for members with access.</p>
          <ToolsGrid />
        </div>
      </section>
    </>
  );
}
