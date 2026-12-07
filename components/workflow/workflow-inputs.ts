import { fieldsExactlyMatch, type FieldMapping, type OperatorField } from "../../app/lib/workflow";

export type InputRequirement = { field: OperatorField; binding?: FieldMapping };

export function workflowInputKey(field: OperatorField, binding?: FieldMapping): string | undefined {
  if (field.system) return;
  if (binding?.sourceType === "parameter") return binding.value ?? field.key;
  if (!binding && field.required) return field.key;
}

// Deriving the workflow boundary never infers or changes an upstream mapping.
export function deriveWorkflowInputs(requirements: InputRequirement[], existing: OperatorField[], startId: string) {
  const fields = new Map<string, OperatorField>();
  const conflicts = new Set<string>();
  const add = (field: OperatorField) => {
    const previous = fields.get(field.key);
    if (previous && !fieldsExactlyMatch(previous, field)) conflicts.add(field.key);
    else fields.set(field.key, field);
  };
  for (const { field, binding } of requirements) {
    const key = workflowInputKey(field, binding);
    if (key !== undefined) {
      add({ ...field, key, required: true });
    } else if (binding?.sourceType === "upstream" && binding.sourceNodeId === startId) {
      const selected = existing.find((item) => item.key === binding.sourceField);
      if (selected) add(selected);
    }
  }
  return { fields: [...fields.values()].filter((field) => !conflicts.has(field.key)), conflicts: [...conflicts] };
}

export function singleTrialInput(value: string): string {
  const rows = value.trim().split(/\r?\n/).filter((row) => row.trim());
  if (rows.length !== 1) throw new Error("试跑仅支持一条数据，请只保留一条输入");
  return rows[0].trim();
}
