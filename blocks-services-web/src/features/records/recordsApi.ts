import { blocksClient } from "../../lib/blocks/client";
import type { SchemaDescriptor } from "./schemaDescriptors";

// One record as the Data Gateway returns it: schema fields plus its id.
// The gateway returns the id as `ItemId` (capital) — normalize to `itemId`.
export type DataRecord = Record<string, unknown> & { itemId?: string; ItemId?: string };
export type RecordPayload = Record<string, unknown>;

function asRecord(value: unknown): Record<string, unknown> {
  return (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
}

function normalizeList(response: unknown): { items: DataRecord[]; totalCount: number } {
  // The gateway nests the page under the generated query name, e.g.
  // { data: { getChecklistItems: { items, totalCount } } } — find whichever
  // object in `data` actually carries an items array (handles any schema).
  const record = asRecord(response);
  const data = asRecord(record.data);
  const carrier = asRecord(
    Object.values(data).find((entry) => entry !== null && typeof entry === "object" && Array.isArray(asRecord(entry).items)) ?? data
  );
  const items = (carrier.items ?? record.items ?? []) as DataRecord[];
  const normalized = items.map((item) => ({ ...item, itemId: (item.itemId ?? item.ItemId) as string | undefined }));
  const carrierCount = typeof carrier.totalCount === "number" ? carrier.totalCount : undefined;
  const topCount = typeof record.totalCount === "number" ? record.totalCount : undefined;
  return { items: normalized, totalCount: carrierCount ?? topCount ?? normalized.length };
}

// Full CRUD against one schema through the shared client. This is the
// supported management surface from app code (see blocks-data-gateway-crud).
export function makeRecordsApi(descriptor: SchemaDescriptor) {
  const fieldNames = descriptor.fields.map((field) => field.name);
  const collection = blocksClient.data.collection<DataRecord>(descriptor.schemaName, { fields: fieldNames });

  return {
    async list(): Promise<{ items: DataRecord[]; totalCount: number }> {
      const response = await collection.list({ pageNo: 1, pageSize: 200 });
      const { items, totalCount } = normalizeList(response);
      if (descriptor.sortField) {
        items.sort((a, b) => Number(a[descriptor.sortField!] ?? 0) - Number(b[descriptor.sortField!] ?? 0));
      }
      return { items, totalCount };
    },
    create(payload: RecordPayload) {
      return collection.create(payload);
    },
    update(record: DataRecord, payload: RecordPayload) {
      if (!record.itemId) throw new Error("Record has no item id.");
      return collection.update(String(record.itemId), payload);
    },
    remove(record: DataRecord) {
      if (!record.itemId) throw new Error("Record has no item id.");
      return collection.delete(String(record.itemId));
    }
  };
}

export function buildPayload(descriptor: SchemaDescriptor, form: Record<string, string | boolean>): RecordPayload {
  const payload: RecordPayload = {};
  for (const field of descriptor.fields) {
    const value = form[field.name];
    if (field.kind === "number") {
      const parsed = Number(value);
      payload[field.name] = Number.isFinite(parsed) ? parsed : 0;
    } else if (field.kind === "boolean") {
      payload[field.name] = Boolean(value);
    } else {
      payload[field.name] = String(value ?? "");
    }
  }
  return payload;
}

// Lightweight total for overview pages: one tiny page, take its totalCount.
export async function countRecords(descriptor: SchemaDescriptor): Promise<number> {
  const collection = blocksClient.data.collection<DataRecord>(descriptor.schemaName, {
    fields: descriptor.fields.map((field) => field.name)
  });
  const response = await collection.list({ pageNo: 1, pageSize: 1 });
  return normalizeList(response).totalCount;
}
