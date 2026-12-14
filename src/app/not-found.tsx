import Link from "next/link";

export default function NotFound() {
  return (
    <div className="login-landing">
      <div className="login-card" style={{ textAlign: "center" }}>
        <h1>Page not found</h1>
        <Link className="btn" href="/">Go home</Link>
      </div>
    </div>
  );
}
