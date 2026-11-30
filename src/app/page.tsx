import ThreadsScreen from "@/components/ThreadsScreen";
import { requirePageSession } from "@/lib/auth/guard";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  await requirePageSession();
  return <ThreadsScreen />;
}
