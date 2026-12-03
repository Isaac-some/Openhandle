import { referenceToken, type NodeReference } from "./node-reference";
import { trialValueAt, type NodeTrialRecord, type TrialSample } from "./trial-run";
import type { OutputShapeField } from "./output-schema";
import type { ConfigurationPlan, DiagnosisNodeSnapshot } from "./diagnosis-repair";

// Local interaction data only. This module does not call a model or an execution service.
export type DiagnosisContext = {
  id: string;
  source: "trial" | "validation" | "draft";
  projectId?: string; workflowId?: string; workflowTitle?: string;
  revision: number;
  recordedAt: string;
  phase: "passed" | "failed" | "blocked";
  inputCount: number;
  attempt?: number;
  sample?: TrialSample;
  executions?: Record<string, NodeTrialRecord>;
  nodes: DiagnosisNodeSnapshot[];
  issues: { nodeId: string; field?: string; message: string }[];
};

export type DiagnosisFinding = {
  id: string;
  location: { nodeId?: string; nodeLabel: string; field?: string };
  assessment: "confirmed" | "suspected";
  cause: string;
  evidence_refs: string[];
  suggestions: { action: string; verification: string; requires: "user" | "developer" }[];
};

export type OutputRequirement = { nodeId: string; field: string; outputPath: string };

export type DiagnosisResult = {
  schema_version: "1.0";
  diagnosis_id: string;
  context: { record_id: string; source: DiagnosisContext["source"]; revision: number; recorded_at: string };
  status: "completed" | "needs_evidence";
  summary: string;
  findings: DiagnosisFinding[];
  evidence: { id: string; type: string; excerpt: string }[];
  missing_evidence: string[];
  followups: { question: string; answer: string }[];
  node_references?: NodeReference[];
  configuration_plan?: ConfigurationPlan;
  output_requirement?: OutputRequirement;
  application?: { state: "applied" | "undone"; message: string };
};

export function createDiagnosisResult(context: DiagnosisContext): DiagnosisResult {
  const validation = context.source !== "trial";
  const sourceLabel = context.source === "draft" ? "草稿检查" : validation ? "校验" : "试跑";
  const findings: DiagnosisFinding[] = context.issues.map((issue, index) => ({
    id: `issue-${index + 1}`,
    location: { nodeId: issue.nodeId, nodeLabel: context.nodes.find((node) => node.id === issue.nodeId)?.label ?? "已移除的节点", field: issue.field },
    assessment: "confirmed",
    cause: issue.message,
    evidence_refs: [`issue-${index + 1}`, "snapshot"],
    suggestions: [{
      action: validation ? "定位该项配置，核对连线、字段来源或必填值。" : "对照该次输出列定义与原始返回，检查标出的字段。",
      verification: validation ? "人工修改后重新校验，确认该项阻断消失。" : "人工调整后重新试跑，并核对实际输出；确认后使用同一样本复验。",
      requires: "user",
    }],
  }));
  return {
    schema_version: "1.0",
    followups: [],
    diagnosis_id: `${context.id}-analysis-1`,
    context: { record_id: context.id, source: context.source, revision: context.revision, recorded_at: context.recordedAt },
    status: validation && findings.length ? "completed" : "needs_evidence",
    summary: findings.length
      ? `本次${sourceLabel}有 ${findings.length} 处问题，已按位置列出。${validation ? "可逐项定位配置。" : "已记录报错，根因仍需结合执行证据核实。"}`
      : validation ? "当前草稿没有已记录的校验报错。可引用节点或字段描述配置问题；尚无本次执行数据。" : "本次试跑已跑通。若结果不符合预期，可描述期望、实际差异和观察到的位置。",
    findings,
    evidence: [
      { id: "snapshot", type: "configuration", excerpt: `${sourceLabel}记录 ${context.id} · 草稿快照 ${context.revision} · ${context.recordedAt}` },
      ...context.issues.map((issue, index) => ({ id: `issue-${index + 1}`, type: validation ? "validation" : "demo_error", excerpt: issue.message })),
    ],
    missing_evidence: validation ? [] : [context.executions
      ? "本轮保存了模拟配置和输入输出。执行服务日志、模型原始返回和生产产物未接入。"
      : "此记录未留存节点执行证据。"],
  };
}

export function addReportedProblems(context: DiagnosisContext, previous: DiagnosisResult, text: string, nodeId: string, field: string): DiagnosisResult {
  if (previous.context.record_id !== context.id) throw new Error("诊断上下文不一致");
  const descriptions = text.split(/[\n；;]+/).map((part) => part.trim()).filter(Boolean);
  if (!descriptions.length) return previous;
  const node = context.nodes.find((item) => item.id === nodeId);
  const findings: DiagnosisFinding[] = descriptions.map((description, index) => ({
    id: `reported-${previous.findings.length + index + 1}`,
    location: { ...(node ? { nodeId: node.id } : {}), nodeLabel: node?.label ?? (context.source !== "trial" ? "本次校验" : "本次运行结果"), ...(field.trim() ? { field: field.trim() } : {}) },
    assessment: "suspected",
    cause: `待核实的用户描述：${description}`,
    evidence_refs: ["snapshot"],
    suggestions: [{
      action: context.source !== "trial" ? "对照该次校验和配置核实描述中的位置；尚未执行，不能据此判断实际输出。" : "补充期望结果与实际差异，对照本次样本、输出文件和相关节点的原始返回。",
      verification: "取得实际证据后确认偏差出现位置；用户描述本身不作为根因已确认的证据。",
      requires: "user",
    }],
  }));
  return {
    ...previous,
    diagnosis_id: `${context.id}-analysis-${previous.findings.length + descriptions.length + 1}`,
    status: "needs_evidence",
    summary: `已补充 ${descriptions.length} 项描述；本次排查共 ${previous.findings.length + descriptions.length} 个问题点。下面保留已有问题，并列出需要核实的位置和下一步。`,
    findings: [...previous.findings, ...findings],
    missing_evidence: Array.from(new Set([...previous.missing_evidence, "新描述尚需对应的预期、实际结果或配置证据，不能直接确认根因。"])),
  };
}

export function checkOutputRequirement(requirement: OutputRequirement, record?: NodeTrialRecord) {
  const value = record?.status === "succeeded" ? trialValueAt(record.outputs, requirement.outputPath) : undefined;
  return { passed: typeof value === "string" && Boolean(value.trim()), value };
}

export function diagnoseMissingOutput(context: DiagnosisContext, previous: DiagnosisResult, question: string, nodeId?: string): DiagnosisResult | undefined {
  const expected = /^(?:结果|输出)(?:必须|需要|应当)包含\s*([A-Za-z_][A-Za-z0-9_]*)\s*(?:字段|列)[。！!]?$/.exec(question)?.[1];
  if (!expected || context.source !== "trial" || previous.application) return;
  const candidates = context.nodes.filter((node) => node.outputRoot && (!nodeId || node.id === nodeId) && context.executions?.[node.id]?.status === "succeeded");
  if (candidates.length !== 1) return;
  const node = candidates[0];
  const requirement = { nodeId: node.id, field: expected, outputPath: `${node.outputRoot}.${expected}` };
  const actual = checkOutputRequirement(requirement, context.executions?.[node.id]);
  if (actual.passed) {
    return { ...previous, summary: `本轮已生成非空的 ${expected} 字段。可在依据中核对实际输出。`,
      output_requirement: requirement, status: "completed", configuration_plan: { id: `${context.id}-output-${expected}`, recordId: context.id, baseRevision: context.revision, changes: [] } };
  }
  const before = node.config?.["AI输出结构"];
  if (node.readOnly || typeof before !== "string") return;
  let shape: OutputShapeField[];
  try { shape = JSON.parse(before); } catch { return; }
  if (!Array.isArray(shape) || shape.some((column) => column.key === expected)) return;
  const reason = `本轮生效配置未声明 ${expected}，实际输出缺少该列。`;
  const summary = `目标是输出非空的 ${expected} 字段。已核对本轮输出与生效配置，可以补充该列后用同一样本复验。`;
  const evidenceId = `output-${node.id}-${expected}`;
  return {
    ...previous, status: "completed", summary, output_requirement: requirement,
    findings: [...previous.findings.filter((finding) => finding.id !== evidenceId), {
      id: evidenceId, location: { nodeId: node.id, nodeLabel: node.label, field: expected }, assessment: "confirmed",
      cause: reason, evidence_refs: [evidenceId],
      suggestions: [{ action: `添加必填输出列 ${expected}`, verification: `核对复验产物是否包含非空的 ${expected}`, requires: "user" }],
    }],
    evidence: [...previous.evidence.filter((item) => item.id !== evidenceId), { id: evidenceId, type: "trial_output", excerpt: `${context.id} · ${node.label} · ${reason}` }],
    configuration_plan: {
      id: `${context.id}-output-${expected}`, recordId: context.id, baseRevision: context.revision,
      changes: [{ nodeId: node.id, nodeLabel: node.label, section: "config", key: "AI输出结构", before,
        after: JSON.stringify([...shape, { key: expected, type: "String", required: true, description: expected }]),
        beforeLabel: shape.map((column) => column.key).join("、"), afterLabel: [...shape.map((column) => column.key), expected].join("、"), reason }],
    },
  };
}

export function addDiagnosisFollowUp(context: DiagnosisContext, previous: DiagnosisResult, question: string): DiagnosisResult {
  if (previous.context.record_id !== context.id) throw new Error("诊断上下文不一致");
  if (!question.trim()) return previous;
  const answer = context.source !== "trial"
    ? `已保留本次校验的 ${previous.findings.length} 个问题点。可查看下方配置方案的修改前后；应用仅作用于当前草稿，随后由你主动试跑验证。`
    : `已沿用本次试跑的 ${previous.findings.length} 个问题点。下一步请提供该次样本的预期与实际差异、相关原始返回或输出文件；当前证据不足以确认根因。`;
  return { ...previous, followups: [...previous.followups, { question: question.trim(), answer }] };
}

export function diagnosisSummary(context: DiagnosisContext, result: DiagnosisResult, verification?: string): string {
  return [
    "Diagnoser · 配置修复记录",
    `${context.source === "trial" ? "试跑" : context.source === "draft" ? "草稿检查" : "校验"}记录：${context.id}｜草稿快照：${context.revision}｜时间：${context.recordedAt}`,
    ...(context.sample ? [`样本：${context.sample.name}｜${context.sample.id}｜${context.attempt ? `第 ${context.attempt} 次试跑` : "独立试跑"}｜原批次：无关联记录`] : []),
    result.summary,
    ...result.findings.map((finding, index) => `${index + 1}. ${finding.location.nodeLabel}${finding.location.field ? ` / ${finding.location.field}` : ""}｜${finding.assessment === "confirmed" ? "已记录的配置错误" : "待核实描述"}\n${finding.cause}\n建议：${finding.suggestions.map((suggestion) => suggestion.action).join(" ")}`),
    ...(result.node_references?.map((reference) => `节点引用：${reference.label}｜完整引用：${referenceToken(reference)}｜工作流：${reference.workflowId}｜快照：${reference.revision}`) ?? []),
    ...(result.configuration_plan?.changes.map((change) => `配置方案：${change.nodeLabel} / ${change.key}\n修改前：${change.beforeLabel}\n修改后：${change.afterLabel}\n原因：${change.reason}`) ?? []),
    ...(result.application ? [`应用状态：${result.application.state} · ${result.application.message}`] : []),
    ...(verification ? [verification] : []),
    ...(context.executions ? [`节点执行：${context.nodes.filter((node) => context.executions?.[node.id]).map((node) => `${node.label} [${context.id}/${node.id}]`).join("、")}`] : []),
    ...result.followups.map((turn) => `追问：${turn.question}\n回复：${turn.answer}`),
    `依据：${result.evidence.map((evidence) => evidence.excerpt).join("；")}`,
    `待核实：${result.missing_evidence.join("；") || "实际执行结果尚未产生，本次仅解释配置校验。"}`,

  ].join("\n\n");
}
