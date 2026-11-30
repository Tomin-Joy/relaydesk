// Plain data types shared by the server and the browser. No imports: this file is safe in client components.

export type Sender = "user" | "agent" | "system";
export type MessageKind = "text" | "request" | "answer" | "event";
export type ThreadStatus = "active" | "archived";
export type RequestStatus = "pending" | "answered" | "cancelled" | "expired";

export interface Message {
  id: number;
  threadId: number;
  sender: Sender;
  kind: MessageKind;
  body: string;
  meta: Record<string, unknown>;
  createdAt: string;
}

export interface RequestInfo {
  id: number;
  threadId: number;
  messageId: number;
  question: string;
  options: string[];
  allowText: boolean;
  status: RequestStatus;
  answerChoice: string | null;
  answerText: string | null;
  answerMessageId: number | null;
  expiresAt: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface LastMessage {
  id: number;
  sender: Sender;
  kind: MessageKind;
  body: string;
  createdAt: string;
}

export interface ThreadSummary {
  id: number;
  title: string;
  status: ThreadStatus;
  createdAt: string;
  updatedAt: string;
  userReadId: number;
  agentReadId: number;
  /** Messages not from the user that the user has not seen yet. */
  unread: number;
  /** Open questions waiting for the user. */
  pending: number;
  /** User messages the agent has not acknowledged yet. */
  unreadForAgent: number;
  last: LastMessage | null;
}

export interface ThreadDetail {
  thread: ThreadSummary;
  messages: Message[];
  requests: RequestInfo[];
}

/** One server-sent event: a new message, plus the request it created or resolved, if any. */
export interface EventPayload {
  message: Message;
  request: RequestInfo | null;
}

export interface PublicSettings {
  ntfyUrl: string;
  ntfyTopic: string;
  ntfyTokenSet: boolean;
  notifyRequests: boolean;
  notifyUpdates: boolean;
  publicUrl: string;
  agentTokenHint: string | null;
  pushDevices: number;
  vapidPublicKey: string;
  version: string;
  dbMode: string;
}
