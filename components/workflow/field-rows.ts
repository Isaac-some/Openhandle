import type { FieldMapping, OperatorField } from "@/app/lib/workflow";

export type FieldDirection = "inputs" | "outputs";
export type FieldRow = { key: string; definition?: OperatorField; draftBinding?: FieldMapping | null };
export type FieldRows = Partial<Record<FieldDirection, FieldRow[]>>;

export function declaredFieldRows(fields: OperatorField[]): FieldRow[] {
  return fields.map((field) => ({ key: field.key, definition: field }));
}

export function fieldsFromRows(rows: FieldRow[], direction: FieldDirection = "outputs"): OperatorField[] {
  return rows.filter((row) => row.key.trim()).map(({ key, definition }) => definition
    ? { ...definition, key }
    : { key, type: "Unknown", semanticType: "field.generic", cardinality: "one", required: direction === "inputs" });
}

export function fieldRowError(rows: FieldRow[]): string | undefined {
  const keys = new Set<string>();
  for (const { key } of rows) {
    if (!key || key.trim() !== key || /[.{}|\r\n]/.test(key)) return "请填写有效的字段名，字段名不能包含点号、花括号、竖线或首尾空格";
    if (keys.has(key)) return `字段名重复：${key}`;
    keys.add(key);
  }
}
