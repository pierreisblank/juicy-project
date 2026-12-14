import Link from "next/link";

export function AdminTabs({ active }: { active: "members" | "tools" }) {
  return (
    <div className="tabs">
      <Link href="/admin" className={active === "members" ? "active" : ""}>Members & access</Link>
      <Link href="/admin/tools" className={active === "tools" ? "active" : ""}>Tools & bots</Link>
      <Link href="/payroll">Payroll</Link>
    </div>
  );
}
