// Server-side per-user chat configuration, stored in the ChatConfig Data
// schema (owner-only RLS: every user reads/writes only the row they
// created). One row per user; save = create first time, update after.
//
// The apiKey column never carries plaintext: it is wrapped into an
// AES-GCM envelope (chatCrypto) with this browser's keyring key
// (chatKeyring) before it rides to the gateway, and unwrapped in memory
// after fetch. Consequence of the secret living in the browser: a
// different browser cannot unwrap a row saved elsewhere and must re-enter
// the API key once (decrypt failure below degrades to an empty key).
import { blocksClient } from "../../lib/blocks/client";
import { decryptField, encryptField } from "./chatCrypto";
import { ensureChatKey } from "./chatKeyring";
import type { ChatSettings } from "./chatSettings";

const SCHEMA = "ChatConfig";
const FIELDS = ["provider", "baseUrl", "apiKey", "model"];

type ConfigRecord = {
  itemId?: string;
  ItemId?: string;
  provider?: string;
  baseUrl?: string;
  apiKey?: string;
  model?: string;
};

function asRecord(value: unknown): Record<string, unknown> {
  return (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
}

// Same nested-page handling as recordsApi/chatHistory: find whichever entry
// in `data` carries the items array.
function normalizeList(response: unknown): ConfigRecord[] {
  const record = asRecord(response);
  const data = asRecord(record.data);
  const carrier = asRecord(
    Object.values(data).find((entry) => entry !== null && typeof entry === "object" && Array.isArray(asRecord(entry).items)) ?? data
  );
  const items = (carrier.items ?? record.items ?? []) as ConfigRecord[];
  return items.map((item) => ({ ...item, itemId: (item.itemId ?? item.ItemId) as string | undefined }));
}

function collection() {
  return blocksClient.data.collection<ConfigRecord>(SCHEMA, { fields: FIELDS });
}

// Undefined = this user has not saved a config yet.
export async function fetchChatConfig(): Promise<ChatSettings | undefined> {
  const response = await collection().list({ pageNo: 1, pageSize: 5 });
  const record = normalizeList(response)[0];
  if (!record?.itemId) return undefined;
  // Unwrap the stored envelope in memory. A decrypt failure means the
  // envelope was written by a different browser's keyring key — degrade to
  // an empty key so Settings asks for it again; the row itself stays valid
  // and the next save re-wraps with THIS browser's key.
  let apiKey = "";
  if (record.apiKey) {
    try {
      apiKey = await decryptField(await ensureChatKey(), record.apiKey);
    } catch {
      console.warn("[chatConfig] stored API key cannot be decrypted in this browser — re-enter it in Settings");
      apiKey = "";
    }
  }
  return {
    provider: record.provider === "anthropic" ? "anthropic" : "openai",
    baseUrl: record.baseUrl || "",
    apiKey,
    model: record.model || "",
    recordId: record.itemId
  };
}

export async function persistChatConfig(settings: ChatSettings): Promise<string> {
  const payload = {
    provider: settings.provider,
    baseUrl: settings.baseUrl.trim(),
    // Wrap before it leaves the browser — the gateway only ever sees the
    // envelope (legacy plaintext rows are wrapped on this first re-save).
    apiKey: await encryptField(await ensureChatKey(), settings.apiKey.trim()),
    model: settings.model.trim()
  };
  const api = collection();

  if (settings.recordId) {
    await api.update(settings.recordId, payload);
    return settings.recordId;
  }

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
}
