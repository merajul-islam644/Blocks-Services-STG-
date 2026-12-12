
// Client-side descriptors for the schemas this console manages. The Data
// Gateway enforces the real schema; these drive the table columns and form
// controls. Fields here must exist in blocks/data/schemas/*.json.
export type FieldKind = "text" | "number" | "boolean" | "select";

export type FieldDescriptor = {
  name: string;
  kind: FieldKind;
  labelKey: string;
  required?: boolean;
  options?: { value: string; labelKey: string }[];
};

export type SchemaDescriptor = {
  schemaName: string;
  titleKey: string;
  fields: FieldDescriptor[];
  sortField?: string;
};

export const schemaDescriptors: SchemaDescriptor[] = [
  {
    schemaName: "ChecklistItem",
    titleKey: "records.schema.checklist",
    sortField: "position",
    fields: [
      { name: "title", kind: "text", labelKey: "records.field.title", required: true },
      {
        name: "area",
        kind: "select",
        labelKey: "records.field.area",
        options: [
          { value: "general", labelKey: "records.area.general" },
          { value: "schedules", labelKey: "records.area.schedules" },
          { value: "workflow", labelKey: "records.area.workflow" },
          { value: "functions", labelKey: "records.area.functions" },
          { value: "proxy", labelKey: "records.area.proxy" }
        ]
      },
      { name: "done", kind: "boolean", labelKey: "records.field.done" },
      { name: "position", kind: "number", labelKey: "records.field.position" }
    ]
  },
  {
    schemaName: "ServiceNote",
    fields: [
      {
        name: "service",
        kind: "select",
        labelKey: "records.field.service",
        options: [
          { value: "general", labelKey: "records.area.general" },
          { value: "schedules", labelKey: "records.area.schedules" },
          { value: "workflow", labelKey: "records.area.workflow" },
          { value: "functions", labelKey: "records.area.functions" },
          { value: "proxy", labelKey: "records.area.proxy" }
        ]
      },
      {
        name: "severity",
        kind: "select",
        labelKey: "records.field.severity",
        options: [
          { value: "info", labelKey: "records.severity.info" },
          { value: "warning", labelKey: "records.severity.warning" },
          { value: "critical", labelKey: "records.severity.critical" }
        ]
      },
      { name: "message", kind: "text", labelKey: "records.field.message", required: true }
    ],
    titleKey: "records.schema.notes"
  }
];
