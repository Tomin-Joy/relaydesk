import { latestMessageId, listMessagesAfter } from "@/lib/core/messages";
import { expireDueRequests, requestForMessage } from "@/lib/core/requests";
import type { EventPayload } from "@/lib/core/types";
import { intQuery, sleep, userRoute } from "@/lib/http";

export const dynamic = "force-dynamic";
// Serverless functions are capped at 60 s on every Vercel plan: the stream ends a little earlier and the
// browser's EventSource reconnects by itself, sending Last-Event-ID so nothing is missed.
export const maxDuration = 60;

const STREAM_MS = 52_000;
const POLL_MS = 1500;
const HEARTBEAT_MS = 15_000;

/** Live updates for the signed-in browser: one event per new message, in id order, across all threads. */
export const GET = userRoute(async (req) => {
  const url = new URL(req.url);
  const lastEventId = Number.parseInt(req.headers.get("last-event-id") || "", 10);
  let cursor = Number.isInteger(lastEventId) && lastEventId >= 0 ? lastEventId : intQuery(url, "after", -1, -1, Number.MAX_SAFE_INTEGER);
  if (cursor < 0) cursor = await latestMessageId();

  const encoder = new TextEncoder();
  const startedAt = Date.now();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (chunk: string) => controller.enqueue(encoder.encode(chunk));
      let lastBeat = Date.now();
      let tick = 0;
      try {
        send(`retry: 2000\nevent: ready\ndata: ${JSON.stringify({ cursor })}\n\n`);
        while (!req.signal.aborted && Date.now() - startedAt < STREAM_MS) {
          if (tick % 6 === 0) await expireDueRequests();
          tick += 1;
          const messages = await listMessagesAfter(cursor, 100);
          for (const message of messages) {
            const payload: EventPayload = { message, request: await requestForMessage(message) };
            send(`id: ${message.id}\nevent: message\ndata: ${JSON.stringify(payload)}\n\n`);
            cursor = message.id;
            lastBeat = Date.now();
          }
          if (Date.now() - lastBeat >= HEARTBEAT_MS) {
            send(": ping\n\n");
            lastBeat = Date.now();
          }
          await sleep(POLL_MS);
        }
      } catch {
        // the client went away or the function is being shut down
      }
      try {
        controller.close();
      } catch {
        /* already closed */
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
});
