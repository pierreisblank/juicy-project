"use server";

import { redirect } from "next/navigation";
import { endSession, startSession, verifyLogin } from "@/lib/auth";

export async function login(_prev: { error?: string } | undefined, formData: FormData) {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password." };
  const user = await verifyLogin(email, password);
  if (!user) return { error: "Wrong email or password." };
  await startSession(user.id);
  const next = String(formData.get("next") ?? "/");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}

export async function logout() {
  await endSession();
  redirect("/");
}
