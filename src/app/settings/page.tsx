import type { Metadata } from "next";
import SettingsScreen from "@/components/SettingsScreen";
import { requirePageSession } from "@/lib/auth/guard";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  await requirePageSession();
  return <SettingsScreen />;
}
