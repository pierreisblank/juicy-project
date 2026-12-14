import { requireUser } from "@/lib/auth";
export const metadata = { title: "Contact" };

export default async function Contact() {
  await requireUser();
  return (
    <div className="container" style={{ maxWidth: 760 }}>
      <div className="page-head">
        <h1>Contact</h1>
      </div>
      <p>Need access to a tool or found a problem with a bot? Reach out to an admin on Discord.</p>
    </div>
  );
}
