import type { Metadata } from "next";
import { redirect } from "next/navigation";
import SetupForm from "@/components/SetupForm";
import { passwordIsSet } from "@/lib/core/settings";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Set up" };

export default async function SetupPage() {
  if (await passwordIsSet()) redirect("/login");
  return <SetupForm />;
}
