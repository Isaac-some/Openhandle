import { describe, expect, it } from "vitest";
import { deriveWorkflowInputs, singleTrialInput } from "./workflow-inputs";
import type { OperatorField } from "@/app/lib/workflow";

const vid: OperatorField = { key: "vid", type: "String", semanticType: "media_locator.vod_id", cardinality: "one", required: true };
describe("workflow input boundary", () => {
  it("derives only unsupplied inputs and deduplicates identical requirements", () => {
    const result = deriveWorkflowInputs([
      { field: vid },
      { field: vid },
      { field: { ...vid, key: "tos_path" } },
    ], [], "start");
    expect(result.fields.map((field) => field.key)).toEqual(["vid", "tos_path"]);
  });
  it("does not turn fixed, optional or system inputs into start fields", () => {
    expect(deriveWorkflowInputs([
      { field: vid, binding: { sourceType: "fixed", value: "123" } },
      { field: { ...vid, required: false } },
      { field: { ...vid, system: true } },
    ], [], "start").fields).toEqual([]);
  });
  it("preserves valid start bindings without repairing broken explicit sources", () => {
    const result = deriveWorkflowInputs([
      { field: vid, binding: { sourceType: "upstream", sourceNodeId: "start", sourceField: "vid" } },
      { field: vid, binding: { sourceType: "upstream", sourceNodeId: "removed", sourceField: "vid" } },
    ], [vid], "start");
    expect(result.fields).toEqual([vid]);
  });
  it("refuses to conflate same-named fields with different contracts", () => {
    const result = deriveWorkflowInputs([
      { field: vid },
      { field: { ...vid, type: "Int" } },
    ], [], "start");
    expect(result.conflicts).toEqual(["vid"]);
  });
  it("retains a start field while an optional consumer still explicitly uses it", () => {
    const result = deriveWorkflowInputs([{ field: { ...vid, required: false }, binding: { sourceType: "upstream", sourceNodeId: "start", sourceField: "vid" } }], [vid], "start");
    expect(result.fields).toEqual([vid]);
  });
  it("accepts exactly one trial input and rejects a pasted batch", () => {
    expect(singleTrialInput("  demo  ")).toBe("demo");
    expect(() => singleTrialInput("one\ntwo")).toThrow("一条");
    expect(() => singleTrialInput(" ")).toThrow("一条");
  });
  it("moves a workflow input requirement onto an intermediate output without retaining an unused start field", () => {
    const path = { ...vid, key: "tos_path" };
    const required = deriveWorkflowInputs([{ field: path, binding: { sourceType: "parameter", value: "tos_path" } }], [vid], "start");
    expect(required.fields.map((field) => field.key)).toEqual(["tos_path"]);
    const mapped = deriveWorkflowInputs([
      { field: vid, binding: { sourceType: "upstream", sourceNodeId: "start", sourceField: "vid" } },
      { field: path, binding: { sourceType: "upstream", sourceNodeId: "transfer", sourceField: "tos_path" } },
    ], [vid, path], "start");
    expect(mapped.fields.map((field) => field.key)).toEqual(["vid"]);
  });
});
