"use server";

import { redirect } from "next/navigation";
import { endSession, startSession, verifyLogin } from "@/lib/auth";

export async function login(_prev: { error?: string } | undefined, formData: FormData) {
  const username = String(formData.get("username") ?? "");
  const password = String(formData.get("password") ?? "");
  if (!username || !password) return { error: "Enter your username and password." };
  const user = await verifyLogin(username, password);
  if (!user) return { error: "Wrong username or password." };
  await startSession(user.id);
  const next = String(formData.get("next") ?? "/");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}

export async function logout() {
  await endSession();
  redirect("/");
}
