import { requireUser } from "@/lib/auth";
export const metadata = { title: "About" };

export default async function About() {
  await requireUser();
  return (
    <div className="container" style={{ maxWidth: 760 }}>
      <div className="page-head">
        <h1>About</h1>
      </div>
      <p>Juicy Management is the home for the tools that keep things running: Discord bots that post updates and reports, and a payroll maker for paying the team.</p>
      <p>Admins add tools, manage members, and decide who can open what. Members log in and see the tools they have been given access to.</p>
    </div>
  );
}
