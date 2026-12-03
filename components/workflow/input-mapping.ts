import { fieldsCompatible, type OperatorField } from "@/app/lib/workflow";

const numericTypes = ["Int", "Float", "Number"];
const scalarTypes = ["String", "Boolean", "Any", "Unknown", ...numericTypes];

export function mappingFieldsCompatible(source: OperatorField, target: OperatorField): boolean {
  const unknown = ["Any", "Unknown"];
  const typesMatch = source.type === target.type || [source.type, target.type].some((type) => unknown.includes(type));
  return typesMatch && source.cardinality === target.cardinality && fieldsCompatible(source, target);
}

export function supportsFixedInput(field: OperatorField): boolean {
  return field.cardinality === "one" && scalarTypes.includes(field.type);
}

export function fixedInputValue(field: OperatorField, value?: string): string | number | boolean | undefined {
  if (!supportsFixedInput(field) || !value?.trim()) return undefined;
  if (field.type === "Boolean") return value === "true" ? true : value === "false" ? false : undefined;
  if (numericTypes.includes(field.type)) {
    const number = Number(value);
    return Number.isFinite(number) && (field.type !== "Int" || Number.isInteger(number)) ? number : undefined;
  }
  return value;
}
