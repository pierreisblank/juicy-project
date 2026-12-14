"use client";

import { useActionState } from "react";
import { login } from "../actions";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(login, undefined);
  return (
    <form action={action} className="stack">
      <input type="hidden" name="next" value={next} />
      <label>Username<input name="username" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} required /></label>
      <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
      {state?.error && <p className="error">{state.error}</p>}
      <button className="btn" type="submit" disabled={pending}>{pending ? "Logging in…" : "Log in"}</button>
    </form>
  );
}
