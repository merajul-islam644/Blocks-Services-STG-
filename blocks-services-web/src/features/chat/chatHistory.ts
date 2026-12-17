// Server-side chat session history, stored in the project's Data Gateway
// (ChatSession schema: title, messagesJson, sessionUpdatedAt). Survives
// reloads, browsers and devices for the signed-in user. One record per
// conversation; the transcript rides along as JSON.
//
// Zero-knowledge at rest, same as the ChatConfig apiKey: the transcript
// (messagesJson) and the title are wrapped into AES-GCM envelopes with the
// browser-local keyring key (chatCrypto/chatKeyring) before they ride to
// the gateway — the stored rows are ciphertext. A session written by a
// different browser cannot be unwrapped here and is skipped (its record
// stays; delete it from another browser or re-save it there).
// sessionUpdatedAt stays plaintext: it is just a sort timestamp.
import { blocksClient } from "../../lib/blocks/client";
import { decryptField, encryptField } from "./chatCrypto";
import { ensureChatKey } from "./chatKeyring";
import type { ChatMessage } from "./chatApi";

export type ChatSession = {
  /** local session id (also the record id once persisted) */
  id: string;
  /** Data Gateway ItemId, absent until the first successful persist */
  recordId?: string;
  title: string;
  updatedAt: number;
  messages: ChatMessage[];
};

const SCHEMA = "ChatSession";
const MAX_SESSIONS = 50;
const FIELDS = ["title", "messagesJson", "sessionUpdatedAt"];

type SessionRecord = {
  itemId?: string;
  ItemId?: string;
  title?: string;
  messagesJson?: string;
  sessionUpdatedAt?: string;
};

function asRecord(value: unknown): Record<string, unknown> {
  return (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
}

// The gateway nests the page under the generated query name, e.g.
// { data: { getChatSessions: { items, totalCount } } } -- find whichever
// object in `data` actually carries an items array (same approach as
// recordsApi, so any schema shape works).
function normalizeList(response: unknown): SessionRecord[] {
  const record = asRecord(response);
  const data = asRecord(record.data);
  const carrier = asRecord(
    Object.values(data).find((entry) => entry !== null && typeof entry === "object" && Array.isArray(asRecord(entry).items)) ?? data
  );
  const items = (carrier.items ?? record.items ?? []) as SessionRecord[];
  return items.map((item) => ({ ...item, itemId: (item.itemId ?? item.ItemId) as string | undefined }));
}

function parseMessages(json: string | undefined): ChatMessage[] {
  if (!json) return [];
  try {
    const parsed: unknown = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (message): message is ChatMessage =>
        Boolean(message) &&
        typeof (message as ChatMessage).content === "string" &&
        typeof (message as ChatMessage).time === "number" &&
        ((message as ChatMessage).role === "user" || (message as ChatMessage).role === "assistant" || (message as ChatMessage).role === "error")
    );
  } catch {
    return [];
  }
}

function collection() {
  return blocksClient.data.collection<SessionRecord>(SCHEMA, { fields: FIELDS });
}

export async function fetchChatSessions(): Promise<ChatSession[]> {
  // Retries for the edge's intermittent CORS drops (TypeError) -- bursty in
  // practice, so one shot after 1s kept failing; walk 1s then 3s.
  const read = async () => {
    const response = await collection().list({ pageNo: 1, pageSize: MAX_SESSIONS });
    const key = await ensureChatKey();
    const sessions = await Promise.all(
      normalizeList(response).map(async (record) => {
        const recordId = record.itemId;
        // Unwrap the stored envelopes in memory. A decrypt failure means the
        // session was written by a different browser's keyring key — empty
        // fields make the filter below drop the row (its record survives for
        // deletion from the browser that wrote it).
        let title = "";
        let messagesJson = "";
        if (record.title || record.messagesJson) {
          try {
            title = await decryptField(key, record.title);
            messagesJson = await decryptField(key, record.messagesJson);
          } catch {
            console.warn("[chatHistory] a session cannot be decrypted in this browser — skipped");
          }
        }
        const messages = parseMessages(messagesJson);
        return {
          id: recordId ?? "",
          recordId,
          title: title || "…",
          updatedAt: Number(record.sessionUpdatedAt ?? 0),
          messages
        };
      })
    );
    return sessions
      .filter((session) => session.id && session.messages.length > 0)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  };
  let lastError: unknown = null;
  for (let attempt = 0; attempt <= WRITE_RETRIES; attempt++) {
    if (attempt > 0) await sleep(attempt === 1 ? 1000 : 3000);
    try {
      return await read();
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Failed to fetch");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

// Network-level retries before the save is declared dead and the toast
// fires. The edge's CORS drops are bursty -- two in a row were enough to
// fail the old single-retry path, so this walks 1.5s then 4s of backoff.
const WRITE_RETRIES = 2;
const WRITE_BACKOFF_MS = [1500, 4000];

// Create or update the record for one conversation; returns the record id.
// The insert mutation's response carries the new record's itemId directly
// (acknowledged/itemId/message/totalImpactedData) -- no lookup-back needed.
//
// The Azure edge in front of the gateway intermittently drops the CORS
// header, which surfaces as TypeError "Failed to fetch" AFTER the write has
// already landed. So a network failure triggers: wait, look the record up
// (dedupe guard), and only retry the write if it truly never landed --
// three write attempts in total before the failure surfaces to the user.
export async function persistChatSession(session: ChatSession): Promise<string> {
  // Wrap the transcript and title before they leave the browser — the
  // gateway only ever sees envelopes (legacy plaintext rows are wrapped on
  // this re-save).
  const key = await ensureChatKey();
  const payload = {
    title: await encryptField(key, session.title),
    // Progress rows are live-only trace — they never persist into the saved
    // transcript.
    messagesJson: await encryptField(key, JSON.stringify(session.messages.filter((message) => message.role !== "progress"))),
    // Stored as a string: the Float field crashed the gateway's insert with
    // "Unexpected Execution Error" (verified by a controlled three-variant
    // insert test on 2026-12-11). The client sorts with Number() anyway.
    sessionUpdatedAt: String(session.updatedAt)
  };
  const api = collection();
  // Self-diagnosing failures: "Failed to fetch" alone cannot distinguish a
  // bursty CORS drop from a payload-size connection reset (every retry of
  // the same oversized payload dies identically) or a stale page running
  // pre-retry code. Attempt count + payload size make the toast itself
  // carry that verdict.
  const payloadChars = payload.messagesJson.length;
  const diagnose = (error: unknown, attempts: number): Error =>
    error instanceof Error ? new Error(`${error.message} (save failed after ${attempts} attempts, payload ${payloadChars} chars)`) : new Error(`Failed to fetch (save failed after ${attempts} attempts, payload ${payloadChars} chars)`);

  if (session.recordId) {
    // Updates rewrite the same payload -- idempotent, so a CORS-drop retry
    // needs no dedupe lookup, just backoff between attempts.
    for (let attempt = 0; ; attempt++) {
      try {
        await api.update(session.recordId, payload);
        return session.recordId;
      } catch (error) {
        if (!(error instanceof TypeError) || attempt >= WRITE_RETRIES) {
          if (error instanceof TypeError) throw diagnose(error, attempt + 1);
          throw error;
        }
        console.warn("[chatHistory] update attempt failed (network)", { attempt: attempt + 1, payloadChars });
        await sleep(WRITE_BACKOFF_MS[attempt] ?? 4000);
      }
    }
  }

  let lastError: unknown = null;
  for (let attempt = 0; attempt <= WRITE_RETRIES; attempt++) {
    if (attempt > 0) {
      await sleep(WRITE_BACKOFF_MS[attempt - 1] ?? 1500);
      // A previous attempt may have landed despite the failed response --
      // look it up before writing a duplicate. The lookup rides the same
      // flaky edge, so its own failure must not abort the retry chain.
      try {
        const landed = (await fetchChatSessions()).find(
          (entry) => entry.title === session.title && Math.abs(entry.updatedAt - session.updatedAt) < 2000
        );
        if (landed?.recordId) return landed.recordId;
      } catch {
        // Lookup failed -- fall through and let the write attempt decide.
      }
    }
    try {
      const response = asRecord(await api.create(payload));
      const data = asRecord(response.data);
      const inserted = Object.values(data)
        .map((entry) => asRecord(entry))
        .find((entry) => typeof entry.itemId === "string" && entry.itemId);
      if (!inserted) {
        const errors = Array.isArray(response.errors) ? response.errors : [];
        const first = asRecord(errors[0]);
        const reason = typeof first.message === "string" && first.message ? first.message : "create response carried no itemId";
        throw new Error(reason);
      }
      return String(inserted.itemId);
    } catch (error) {
      if (!(error instanceof TypeError)) throw error; // real errors surface immediately
      lastError = error;
      console.warn("[chatHistory] create attempt failed (network)", { attempt: attempt + 1, payloadChars });
    }
  }
  throw diagnose(lastError, WRITE_RETRIES + 1);
}

export async function deleteChatSession(recordId: string): Promise<void> {
  // Hard delete is idempotent server-side, so a CORS-drop retry just
  // replays it -- same backoff as the write path.
  let lastError: unknown = null;
  for (let attempt = 0; attempt <= WRITE_RETRIES; attempt++) {
    if (attempt > 0) await sleep(WRITE_BACKOFF_MS[attempt - 1] ?? 1500);
    try {
      await collection().delete(recordId);
      return;
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Failed to fetch");
}

export function upsertSession(list: ChatSession[], session: ChatSession): ChatSession[] {
  const rest = list.filter((entry) => entry.id !== session.id);
  return [{ ...session }, ...rest].slice(0, MAX_SESSIONS);
}

export function titleFor(messages: ChatMessage[]): string {
  const first = messages.find((message) => message.role === "user");
  if (!first) return "…";
  const text = first.content.trim().replace(/\s+/g, " ");
  return text.length > 60 ? `${text.slice(0, 60)}…` : text;
}
