import { notFound } from "next/navigation";
import ThreadScreen from "@/components/ThreadScreen";
import { requirePageSession } from "@/lib/auth/guard";

export const dynamic = "force-dynamic";

export default async function ThreadPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePageSession();
  const { id } = await params;
  const n = Number.parseInt(id, 10);
  if (!Number.isInteger(n) || n <= 0) notFound();
  return <ThreadScreen id={n} />;
}
