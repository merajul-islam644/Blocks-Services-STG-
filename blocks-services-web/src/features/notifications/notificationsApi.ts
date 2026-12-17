import { blocksClient } from "../../lib/blocks/client";

// Defensive wrappers over blocksClient.notifier.* (blocks-notifier skill). The
// SDK returns loose records here — validate at the boundary, same as storageApi.

export type InboxNotification = {
  id: string;
  text: string;
  createdTime?: string;
  isRead: boolean;
};

export type InboxPage = {
  items: InboxNotification[];
  total: number;
  unreadCount: number;
};

function asRecord(value: unknown): Record<string, unknown> {
  return (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
}

function pickString(source: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "string" && value) return value;
  }
  return undefined;
}

function toInboxItem(raw: Record<string, unknown>): InboxNotification | null {
  const id = pickString(raw, ["id", "notificationId", "itemId"]);
  if (!id) return null;
  // denormalizedPayload is the human-facing text the sender supplied; payload
  // is the structured alternative. Show whichever exists, JSON-ish or plain.
  const rawText = pickString(raw, ["denormalizedPayload", "payload", "title"]);
  let text = rawText ?? "";
  if (text.startsWith("{") || text.startsWith("[")) {
    try {
      const parsed = JSON.parse(text);
      text = typeof parsed === "string" ? parsed : Object.entries(asRecord(parsed)).map(([key, value]) => `${key}: ${String(value)}`).join(" · ");
    } catch {
      // keep the raw string
    }
  }
  return {
    id,
    text,
    createdTime: pickString(raw, ["createdTime", "createdDate"]),
    isRead: raw.isRead === true || raw.readStatus === 1 || raw.readStatus === "Read"
  };
}

export async function listInbox(unreadOnly = false): Promise<InboxPage> {
  const response = asRecord(
    await blocksClient.notifier.getNotifications({
      ...(unreadOnly ? { isUnreadOnly: true } : {}),
      page: 1,
      pageSize: 25
    } as Parameters<typeof blocksClient.notifier.getNotifications>[0])
  );
  const data = asRecord(response.data);
  const rows = (data.notifications ?? response.notifications ?? []) as Record<string, unknown>[];
  const items = rows
    .map(toInboxItem)
    .filter((item): item is InboxNotification => item !== null)
    .sort((a, b) => (b.createdTime ?? "").localeCompare(a.createdTime ?? ""));
  const unreadCount = Number(data.unReadNotificationsCount ?? response.unReadNotificationsCount ?? items.filter((item) => !item.isRead).length);
  const total = Number(data.totalNotificationsCount ?? response.totalNotificationsCount ?? items.length);
  return { items, total, unreadCount };
}

export async function markNotificationRead(id: string): Promise<void> {
  await blocksClient.notifier.markNotificationAsRead({ id } as Parameters<typeof blocksClient.notifier.markNotificationAsRead>[0]);
}

export async function markAllNotificationsRead(): Promise<void> {
  await blocksClient.notifier.markAllNotificationAsRead();
}

// Direct self-send through the documented notify surface — used for the demo
// action and inbox verification. app-announcement is this project's own custom
// configuration (created via `blocks notification save`): in-app channel,
// persisted to the inbox, targets explicit users.
export const DEMO_NOTIFICATION_CONFIGURATION = "app-announcement";

export async function sendDemoNotification(currentUserId: string, text: string): Promise<void> {
  await blocksClient.notifier.notify({
    configurationName: DEMO_NOTIFICATION_CONFIGURATION,
    userIds: [currentUserId],
    denormalizedPayload: text
  } as Parameters<typeof blocksClient.notifier.notify>[0]);
}
