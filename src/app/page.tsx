import Link from "next/link";
import { ToolsGrid } from "@/components/ToolsGrid";
import { currentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

const FEATURES = [
  { icon: "🤖", title: "Discord bots", text: "Every bot gets its own page and a live Online / Offline light." },
  { icon: "📣", title: "Live reports", text: "Bots post updates and reports here the moment they happen." },
  { icon: "💵", title: "Payroll in minutes", text: "Set rates and deductions once, then make payslips each cutoff." },
];

export default async function Home() {
  const user = await currentUser();
  return (
    <>
      <section className="hero">
        <div className="container">
          <span className="eyebrow"><span className="dot" aria-hidden /> Bots, reports and payroll in one place</span>
          <h1><span className="grad-text">Juicy</span> Management</h1>
          <p>The home for our Discord bots, their live reports, and payroll. Log in to open the tools you have access to.</p>
          <div className="actions">
            <Link href="/tools" className="btn large">Explore tools</Link>
            {user ? <Link href="/about" className="btn ghost large">About us</Link> : <Link href="/login" className="btn ghost large">Log in</Link>}
          </div>
        </div>
      </section>
      <div className="container">
        <div className="features">
          {FEATURES.map((f) => (
            <div className="feature" key={f.title}>
              <div className="ficon" aria-hidden>{f.icon}</div>
              <h3>{f.title}</h3>
              <p>{f.text}</p>
            </div>
          ))}
        </div>
      </div>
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
