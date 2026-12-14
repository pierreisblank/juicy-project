import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { ThemeToggle } from "@/components/ThemeToggle";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  if (await currentUser()) redirect(next || "/");
  return (
    <div className="login-landing">
      <div className="corner"><ThemeToggle /></div>
      <div className="login-card">
        <div className="brand">
          <h1 className="sr-only">Juicy Management</h1>
          <img src="/logo-mark.png" alt="Juicy Marketing & Management" width={477} height={317} />
          <p>Bots, reports and payroll in one place.</p>
        </div>
        <div className="panel">
          <h2>Log in</h2>
          <LoginForm next={next || "/"} />
          <p style={{ color: "var(--muted)", fontSize: ".9rem", marginBottom: 0 }}>Accounts are created by an admin.</p>
        </div>
      </div>
    </div>
  );
}
