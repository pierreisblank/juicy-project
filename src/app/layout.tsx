import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { cookies } from "next/headers";
import { currentUser } from "@/lib/auth";
import { ThemeToggle } from "@/components/ThemeToggle";
import { logout } from "./actions";

export const metadata: Metadata = {
  title: { default: "Juicy Management", template: "%s · Juicy Management" },
  description: "Juicy Management: one home for our Discord bots, reports and payroll.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser().catch(() => null);
  const theme = (await cookies()).get("jm_theme")?.value === "light" ? "light" : "dark";
  if (!user) {
    // Logged-out visitors only ever see the login screen.
    return (
      <html lang="en" data-theme={theme}>
        <body>
          <main>{children}</main>
        </body>
      </html>
    );
  }
  return (
    <html lang="en" data-theme={theme}>
      <body>
        <header className="nav">
          <div className="container nav-inner">
            <Link href="/" className="logo"><img src="/logo.png" alt="" />Juicy Management</Link>
            <nav className="nav-links">
              <Link href="/">Home</Link>
              <Link href="/tools">Tools</Link>
              <Link href="/about">About</Link>
              <Link href="/contact">Contact</Link>
              {user.role === "admin" && <Link href="/admin">Admin</Link>}
            </nav>
            <div className="nav-right">
              <ThemeToggle />
              <span className="pill" title={"@" + user.username}>{user.name} · {user.role}</span>
              <form action={logout}>
                <button className="btn small ghost" type="submit">Log out</button>
              </form>
            </div>
          </div>
        </header>
        <main>{children}</main>
        <footer className="site">
          <div className="container">
            <span>© 2026 Juicy Management</span>
            <span>
              <Link href="/tools">Tools</Link>
              <Link href="/about">About</Link>
              <Link href="/contact">Contact</Link>
            </span>
          </div>
        </footer>
      </body>
    </html>
  );
}
