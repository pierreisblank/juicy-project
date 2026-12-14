import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  if (await currentUser()) redirect(next || "/");
  return (
    <div className="auth-wrap"><div className="container auth-box">
      <div className="panel">
        <h2>Log in to Juicy Management</h2>
        <LoginForm next={next || "/"} />
        <p style={{ color: "var(--muted)", fontSize: ".9rem", marginBottom: 0 }}>Accounts are created by an admin.</p>
      </div>
    </div></div>
  );
}
