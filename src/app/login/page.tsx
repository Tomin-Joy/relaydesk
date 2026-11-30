import type { Metadata } from "next";
import { redirect } from "next/navigation";
import LoginForm from "@/components/LoginForm";
import { hasPageSession } from "@/lib/auth/guard";
import { passwordIsSet } from "@/lib/core/settings";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage() {
  if (!(await passwordIsSet())) redirect("/setup");
  if (await hasPageSession()) redirect("/");
  return <LoginForm />;
}
