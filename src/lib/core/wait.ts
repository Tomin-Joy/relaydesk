import { sleep } from "@/lib/http";
import { agentInbox, markAgentRead } from "./messages";
import { expireDueRequests, getRequest } from "./requests";
import type { Message, RequestInfo } from "./types";

export const WAIT_DEFAULT_SEC = 50;
/** Keep under the serverless function limit (60 s on every Vercel plan); the agent loops as needed. */
export const WAIT_MAX_SEC = 55;
const POLL_MS = 1000;

export interface WaitResult {
  /** The request's final status, "pending" on timeout, or "message" when the user wrote something else. */
  status: RequestInfo["status"] | "message";
  request: RequestInfo | null;
  answer: { choice: string | null; text: string | null } | null;
  messages: Message[];
}

/**
 * Blocks until the question is answered / withdrawn / expired, until the user posts any other message
 * in the thread, or until the timeout. With ack=true the agent's read cursor moves past what is returned.
 */
export async function waitForRequest(requestId: number, timeoutSec: number, ack: boolean): Promise<WaitResult> {
  const deadline = Date.now() + Math.min(Math.max(timeoutSec, 0), WAIT_MAX_SEC) * 1000;
  let tick = 0;
  for (;;) {
    if (tick % 5 === 0) await expireDueRequests();
    tick += 1;
    const request = await getRequest(requestId);
    if (!request) return { status: "cancelled", request: null, answer: null, messages: [] };
    if (request.status !== "pending") {
      if (ack && request.answerMessageId) await markAgentRead(request.threadId, request.answerMessageId);
      return {
        status: request.status,
        request,
        answer: request.status === "answered" ? { choice: request.answerChoice, text: request.answerText } : null,
        messages: [],
      };
    }
    const messages = await agentInbox(request.threadId, ack);
    if (messages.length) return { status: "message", request, answer: null, messages };
    if (Date.now() >= deadline) return { status: "pending", request, answer: null, messages: [] };
    await sleep(POLL_MS);
  }
}

/** Blocks until the user posts in the thread (commands, answers) or the timeout passes. */
export async function waitForInbox(threadId: number, timeoutSec: number, ack: boolean): Promise<Message[]> {
  const deadline = Date.now() + Math.min(Math.max(timeoutSec, 0), WAIT_MAX_SEC) * 1000;
  for (;;) {
    const messages = await agentInbox(threadId, ack);
    if (messages.length || Date.now() >= deadline) return messages;
    await sleep(POLL_MS);
  }
}
