import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { makeRecordsApi, type DataRecord, type RecordPayload } from "./recordsApi";
import type { SchemaDescriptor } from "./schemaDescriptors";

export function useRecordsQuery(descriptor: SchemaDescriptor) {
  const api = makeRecordsApi(descriptor);
  return useQuery({
    queryKey: ["records", descriptor.schemaName],
    queryFn: () => api.list()
  });
}

export function useRecordMutations(descriptor: SchemaDescriptor) {
  const queryClient = useQueryClient();
  const api = makeRecordsApi(descriptor);
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["records", descriptor.schemaName] });

  return {
    create: useMutation({ mutationFn: (payload: RecordPayload) => api.create(payload), onSuccess: invalidate }),
    update: useMutation({ mutationFn: ({ record, payload }: { record: DataRecord; payload: RecordPayload }) => api.update(record, payload), onSuccess: invalidate }),
    remove: useMutation({ mutationFn: (record: DataRecord) => api.remove(record), onSuccess: invalidate })
  };
}
