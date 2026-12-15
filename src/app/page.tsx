import Link from "next/link";
import { ToolsGrid } from "@/components/ToolsGrid";
import { requireUser } from "@/lib/auth";
import { MemberLog, type SP } from "@/components/Attendance";
import { MySchedule } from "@/components/Schedule";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  if (user.role === "chatter") {
    // Chatters get their own home: their attendance.
    return (
      <div className="container">
        <div className="page-head">
          <h1>Hi, {user.name}</h1>
          <p>Your schedule and attendance. Type <code>/clockin</code> in Discord when you start and <code>/clockout</code> when you finish. Times are Philippine time.</p>
        </div>
        <MySchedule userId={user.id} />
        <MemberLog sp={await searchParams} user={user} path="/" />
      </div>
    );
  }
  return (
    <>
      <section className="hero">
        <div className="container">
          <h1 className="sr-only">Juicy Management</h1>
          <img className="hero-logo" src="/logo-mark.svg" alt="Juicy Marketing & Management" width={477} height={317} />
          <p>Welcome back, {user.name}. Your Discord bots, their live reports, and payroll, all in one place.</p>
          <div className="actions">
            <Link href="/tools" className="btn large">Explore tools</Link>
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
