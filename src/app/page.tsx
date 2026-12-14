import Link from "next/link";
import { ToolsGrid } from "@/components/ToolsGrid";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await requireUser();
  return (
    <>
      <section className="hero">
        <div className="container">
          <h1 className="sr-only">Juicy Management</h1>
          <img className="hero-logo" src="/logo-mark.svg" alt="Juicy Marketing & Management" width={477} height={317} />
          <p>Welcome back, {user.name}. Your Discord bots, their live reports, and payroll, all in one place.</p>
          <div className="actions">
            <Link href="/tools" className="btn large">Explore tools</Link>
            <Link href="/about" className="btn ghost large">About us</Link>
          </div>
        </div>
      </section>
      <section className="block">
        <div className="container">
          <h2>Tools</h2>
          <p className="lead">Bots report here automatically. Tools with a lock are for members with access.</p>
          <ToolsGrid />
        </div>
      </section>
    </>
  );
}
