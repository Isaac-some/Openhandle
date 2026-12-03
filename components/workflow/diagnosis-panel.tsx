"use client";

import { useEffect, useRef, useState, type FormEvent, type PointerEvent } from "react";
import { ArrowUp, ChevronRight, Copy, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AiAssistantCard } from "@/components/ui/ai-assistant-card";
import { addDiagnosisFollowUp, addReportedProblems, checkOutputRequirement, createDiagnosisResult, diagnoseMissingOutput, diagnosisSummary, type DiagnosisContext, type DiagnosisResult } from "./prototype-diagnosis";
import { mergeNodeReferences, nodeReferenceKey, referenceParts, referencePattern, referenceToken, readNodeReferencePaste, resolveNodeReference, type NodeReference } from "./node-reference";
import { NodeReferenceView } from "./node-reference-view";
import { ReferenceTextEditor } from "./reference-text-editor";
import type { NodeTrialRecord, TrialSample } from "./trial-run";
import { createConfigurationPlan, type ConfigurationPlan, type RepairOutcome } from "./diagnosis-repair";

type Session = {
  result: DiagnosisResult; messages: { question: string; answer: string; references: NodeReference[] }[]; input: string;
  repair?: RepairOutcome;
  acceptance?: "passed" | "failed";
  feedbackEligible: boolean; feedback?: "已确认定位" | "仍未定位";
};
type VerificationRun = { id: string; revision: number; phase: string; sample: TrialSample; records: Record<string, NodeTrialRecord> };
const suggestions = ["结果必须包含 title 字段", "其他同类素材也会这样吗？"];
const executionLabels = { queued: "等待运行", running: "运行中", succeeded: "已执行", failed: "失败", unexecuted: "未执行" };
const sourceName = (context: DiagnosisContext) => context.source === "trial" ? "试跑" : context.source === "draft" ? "当前草稿" : "配置校验";

export function DiagnosisPanel({ context, records, visible, draftRevision, references, liveNodeIds, onAddReferences, onSelectRecord, onRemoveReference, onMinimize, onViewErrors, onFocus, onNotice, onApply, onRetry, onUndo, currentSample, trialRuns, onViewTrial, onViewSample }: {
  context: DiagnosisContext; records: DiagnosisContext[]; visible: boolean; draftRevision: number; references: NodeReference[]; liveNodeIds: string[];
  onAddReferences: (references: NodeReference[]) => void; onSelectRecord: (id: string) => void; onRemoveReference: (id: string) => void;
  onMinimize: () => void; onViewErrors: (nodeId?: string) => void; onFocus: (id: string, field?: string) => void; onNotice: (message: string) => void;
  onApply: (plan: ConfigurationPlan, sample?: TrialSample) => RepairOutcome;
  onRetry: (plan: ConfigurationPlan, sample: TrialSample) => RepairOutcome;
  onUndo: (plan: ConfigurationPlan) => RepairOutcome;
  currentSample: TrialSample | null; trialRuns: VerificationRun[];
  onViewTrial: (id: string, nodeId?: string) => void; onViewSample: (sample: TrialSample) => void;
}) {
  const [session, setSession] = useState<Session>(() => {
    const result = { ...createDiagnosisResult(context), configuration_plan: createConfigurationPlan(context) };
    return { result, messages: context.issues.length ? [{ question: "", answer: result.summary, references: [] }] : [], input: "", feedbackEligible: Math.random() < 0.1 };
  });
  const [position, setPosition] = useState(() => ({ x: typeof window === "undefined" ? 72 : Math.max(72, window.innerWidth - 510), y: 150 }));
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const panel = useRef<HTMLElement>(null); const feed = useRef<HTMLDivElement>(null);
  const repairStatus = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; startX: number; startY: number } | null>(null);
  const plan = session.result.configuration_plan!;
  const applied = session.result.application?.state === "applied";
  const stale = draftRevision !== context.revision && !applied;
  const sample = context.sample ?? (context.source !== "trial" ? currentSample ?? undefined : undefined);
  const verificationRun = trialRuns.find((item) => item.id === session.repair?.trial?.id);
  const verificationRecord = session.result.output_requirement ? verificationRun?.records[session.result.output_requirement.nodeId] : undefined;
  const requiredColumn = session.result.output_requirement;
  const objectiveCheck = requiredColumn && verificationRun?.phase !== "running" ? checkOutputRequirement(requiredColumn, verificationRecord) : undefined;
  const trialStatus = verificationRun?.phase === "passed" ? "试跑完成" : verificationRun?.phase === "failed" ? "试跑未完成"
    : verificationRun?.phase === "running" ? "试跑中" : session.repair?.trial?.error ? "已应用，试跑未启动"
    : session.repair?.trial?.id ? "试跑原记录不可用" : "尚未试跑";
  const acceptanceStatus = verificationRun?.phase === "passed"
    ? (objectiveCheck ? objectiveCheck.passed : session.acceptance === "passed") ? "本条已验证"
      : objectiveCheck || session.acceptance === "failed" ? "本条未达标" : "待你确认"
    : verificationRun?.phase === "failed" ? "本条未达标" : "待试跑";
  const verificationSummary = session.repair ? `配置版本 ${session.repair.revision} · ${trialStatus} · ${acceptanceStatus}${verificationRun ? ` · ${verificationRun.id} · ${verificationRun.sample.name}` : ""}`
    : undefined;
  // References added from a node's "引用到诊断" action enter the same editable draft.
  const composerValue = [session.input, ...references.filter((reference) => !referenceParts(session.input).includes(referenceToken(reference))).map(referenceToken)].filter(Boolean).join(" ");
  const activeReferences = mergeNodeReferences([], referenceParts(composerValue).flatMap((part) => {
    const known = references.filter((reference) => referenceToken(reference) === part);
    const parsed = readNodeReferencePaste("", part, context);
    return known.length ? known : parsed ? [parsed] : [];
  }));
  const invalid = activeReferences.filter((reference) => !resolveNodeReference(reference, context, liveNodeIds).valid);
  const hasInvalidReferences = !!invalid.length || (composerValue.match(referencePattern) ?? []).some((token) => !activeReferences.some((reference) => referenceToken(reference) === token));
  useEffect(() => { if (visible && session.messages.length && feed.current) feed.current.scrollTop = feed.current.scrollHeight; }, [visible, session.messages.length]);
  useEffect(() => {
    if (visible && !evidenceOpen) repairStatus.current?.scrollIntoView({ block: "nearest" });
  }, [visible, evidenceOpen, trialStatus, acceptanceStatus]);
  const update = (change: Partial<Session>) => setSession((current) => ({ ...current, ...change }));
  const focus = (reference: NodeReference) => {
    const resolved = resolveNodeReference(reference, context, liveNodeIds);
    if (!resolved.valid) { onNotice(resolved.reason); return; }
    onFocus(reference.nodeId, reference.field?.path); setPosition({ x: 72, y: 150 });
  };
  const startDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target as HTMLElement).closest("button")) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, startX: position.x, startY: position.y };
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current || !panel.current) return;
    const rect = panel.current.getBoundingClientRect();
    setPosition({ x: Math.max(48, Math.min(window.innerWidth - rect.width - 8, drag.current.startX + event.clientX - drag.current.x)), y: Math.max(134, Math.min(window.innerHeight - rect.height - 8, drag.current.startY + event.clientY - drag.current.y)) });
  };
  const changeDraft = (value: string) => {
    update({ input: value });
    references.filter((reference) => !referenceParts(value).includes(referenceToken(reference))).forEach((reference) => onRemoveReference(nodeReferenceKey(reference)));
  };
  const send = (text: string, linkedReferences: NodeReference[], fromSuggestion = false) => {
    const question = text.trim();
    if (!question) return;
    const linked = [...new Set(linkedReferences.map((reference) => reference.nodeId))];
    const field = linkedReferences.find((reference) => reference.field)?.field?.path ?? "";
    const diagnosed = diagnoseMissingOutput(context, session.result, question, linked.length === 1 ? linked[0] : undefined);
    let result = diagnosed ?? (!session.messages.length && !context.issues.length && !fromSuggestion
      ? addReportedProblems(context, session.result, question, linked.length === 1 ? linked[0] : "", field)
      : addDiagnosisFollowUp(context, session.result, question));
    result = { ...result, node_references: mergeNodeReferences(result.node_references ?? [], linkedReferences) };
    const location = linkedReferences.length ? `已关联${linkedReferences.map((reference) => `「${reference.label}${reference.field ? ` · ${reference.field.path}` : ""}」`).join("、")}。` : "";
    const answer = question === suggestions[1]
      ? "目前只有本条样本的证据。要判断其他同类素材，请另选一条素材单独试跑，再对照输入和结果。"
      : diagnosed?.summary ?? (session.messages.length ? result.followups.at(-1)?.answer ?? result.summary : "已保留你的描述。请补充预期和实际结果；可以展开依据核对本次记录。");
    update({ result, ...(fromSuggestion ? {} : { input: "" }), messages: [...session.messages, { question, answer: location + answer, references: linkedReferences }] });
    if (!fromSuggestion) references.forEach((reference) => onRemoveReference(nodeReferenceKey(reference)));
    setEvidenceOpen(false);
  };
  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (hasInvalidReferences) { onNotice("请移除失效引用，或切换到对应记录后发送"); return; }
    send(composerValue, activeReferences);
  };
  const renderReference = (reference: NodeReference, key: string) => <NodeReferenceView key={key} reference={reference} context={context} liveNodeIds={liveNodeIds} hideIcon={false} onFocus={() => focus(reference)} onNotice={onNotice} />;
  const apply = (action: "apply" | "undo" | "retry") => {
    const outcome = action === "undo" ? onUndo(plan) : action === "retry" && sample ? onRetry(plan, sample) : onApply(plan, sample);
    onNotice(outcome.message);
    if (!outcome.ok) return;
    update({
      ...(action === "undo" ? {} : { repair: outcome }),
      result: { ...session.result, application: { state: action === "undo" ? "undone" : "applied", message: outcome.message } },
    });
  };
  const summary = () => diagnosisSummary(context, session.result, verificationSummary);
  const copy = async () => {
    try { await navigator.clipboard.writeText(summary()); onNotice("研发摘要已复制"); }
    catch { onNotice("请展开结构化记录后复制摘要"); }
  };
  const evidence = <section className="p2-diagnosis-evidence" aria-label="诊断依据汇总">
    <h3>诊断依据</h3>
    <p>{sourceName(context)} · 版本 {context.revision} · {context.recordedAt}</p>
    {context.sample && <div className="p2-diagnosis-sample"><strong>{context.sample.name}</strong><small>{context.attempt ? `第 ${context.attempt} 次试跑 · ` : ""}{context.id}</small><small>{context.sample.source === "local" ? "独立试跑 · 本地样本" : "平台演示样本 · 无原批次记录"}</small><button className="p2-evidence-link" onClick={() => onViewSample(context.sample!)}>查看本次样本<ChevronRight size={14} /></button></div>}
    {records.length > 1 && <label>关联记录<select aria-label="诊断记录" value={context.id} onChange={(event) => onSelectRecord(event.target.value)}>{records.map((record) => <option key={record.id} value={record.id}>{sourceName(record)} · 版本 {record.revision} · {record.recordedAt}</option>)}</select></label>}
    <h4>报错信息</h4>{context.issues.length ? context.issues.map((issue, index) => <p key={index}><strong>{context.nodes.find((node) => node.id === issue.nodeId)?.label}{issue.field ? ` · ${issue.field}` : ""}</strong><br />{issue.message}</p>) : <p>当前记录没有报错信息。</p>}
    <button className="p2-evidence-link" onClick={() => onViewErrors()}>打开对应{context.source === "trial" ? "试跑结果" : "配置检查"}<ChevronRight size={14} /></button>
    <h4>{context.source === "trial" ? "本次节点执行" : "本次配置"}</h4>
    {context.nodes.map((node) => {
      const record = context.executions?.[node.id];
      return <details key={node.id}><summary>{node.label}{record ? ` · ${executionLabels[record.status]}` : ""}</summary>
        {record?.status === "unexecuted" ? <p>{record.error ?? "本节点未执行"}</p> : <>
          {record?.error && <p className="p2-error">{record.error}</p>}
          <pre>{JSON.stringify(record ? { 生效配置: record.config, 实际输入: record.inputs, 实际来源: record.inputSources ?? "此轮未留存逐字段来源", 输出: record.outputs ?? "暂无产出" } : { 节点: node.id, 配置: node.config, 已配置映射: node.mappings }, null, 2)}</pre>
          {record && <button className="p2-evidence-link" onClick={() => onViewErrors(node.id)}>查看这一步的试跑记录<ChevronRight size={14} /></button>}
        </>}
      </details>;
    })}
    {session.result.missing_evidence.length > 0 && <><h4>待补充依据</h4>{session.result.missing_evidence.map((item) => <p key={item}>{item}</p>)}</>}
    <details><summary>结构化记录</summary><pre>{summary()}</pre></details>
    <button className="p2-evidence-link" onClick={copy}><Copy size={14} />复制研发摘要</button>
  </section>;
  return <section ref={panel} className="p2-diagnoser p2-diagnoser-floating" aria-label="Diagnoser 对话框" hidden={!visible} style={{ left: position.x, top: position.y }}>
    <AiAssistantCard feedRef={feed} empty={!session.messages.length && !evidenceOpen && context.source !== "trial"}
      header={<div className="p2-diagnoser-window-bar" onPointerDown={startDrag} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}><strong>Diagnoser</strong><button aria-label="关闭 Diagnoser" title="关闭并保留对话" onClick={onMinimize}><X size={18} /></button></div>}
      context={<div className="p2-chat-context"><span>{sourceName(context)} · 版本 {context.revision}{context.source === "trial" && " · 模拟"}{context.attempt ? ` · 第 ${context.attempt} 次` : ""}</span><button aria-expanded={evidenceOpen} onClick={() => setEvidenceOpen(!evidenceOpen)}>{evidenceOpen ? "返回对话" : "查看依据"}</button>{stale && <small>草稿已变化，本次对话保留原记录</small>}</div>}
      composer={<form className="p2-chat-compose" onSubmit={submit}>
        <div className="p2-chat-input-shell"><ReferenceTextEditor id={`diagnoser-input-${context.id}`} label="给 Diagnoser 的消息" value={composerValue} context={context} references={activeReferences} richReferences placeholder="描述问题，或粘贴节点／字段引用…" onChange={changeDraft} onReferencePaste={(reference) => onAddReferences([reference])} onFocusReference={focus} onSubmit={submit} /><button type="submit" aria-label="发送消息" disabled={!composerValue.trim() || hasInvalidReferences}><ArrowUp size={18} /></button></div>
        {context.source === "trial" && !evidenceOpen && <div className="p2-diagnosis-suggestions" aria-label="猜你想问">{suggestions.filter((question) => !session.messages.some((message) => message.question === question) && (question !== suggestions[0] || context.phase === "passed")).map((question) => <button key={question} type="button" onClick={() => send(question, [], true)}>{question}</button>)}</div>}
        {hasInvalidReferences && <p className="p2-reference-error" role="alert">引用已失效，请移除或切换对应记录。</p>}
      </form>}
    >{evidenceOpen ? evidence : !session.messages.length && context.source === "trial" ? <div className="p2-chat-answer"><strong>{context.sample?.name}</strong><p>这条试跑已完成。告诉我预期结果与实际差异，或用下面的问题直接检查输出。</p></div> : session.messages.map((message, index) => <div className="p2-chat-turn" key={index}>
      {message.question && <div className="p2-chat-user" aria-label="你发送的消息">{referenceParts(message.question).map((part, partIndex) => { const reference = message.references.find((reference) => referenceToken(reference) === part); return reference ? renderReference(reference, String(partIndex)) : <span key={partIndex}>{part}</span>; })}</div>}
      <div className="p2-chat-answer"><strong>Diagnoser</strong><p>{message.answer}</p>
        {index === session.messages.length - 1 && <>
          {!!session.result.findings.length && <ul className="p2-chat-findings">{session.result.findings.map((finding) => <li key={finding.id}><button onClick={() => finding.location.nodeId && onFocus(finding.location.nodeId, finding.location.field)}>{finding.location.nodeLabel}{finding.location.field ? ` · ${finding.location.field}` : ""}<ChevronRight size={13} /></button><p>{finding.cause}</p></li>)}</ul>}
          {!!plan.changes.length && <details className="p2-chat-repair">
            <summary>查看修正方案 · {plan.changes.length} 项</summary>
            <div className="p2-repair-preview"><p>目标草稿 · {context.workflowTitle ?? "当前工作流"} · 版本 {plan.baseRevision}</p>{sample && <><p>复验样本 · {sample.name}</p><p>复验步骤 · 应用变更、校验草稿、试跑本条</p></>}<p>{requiredColumn ? `通过条件 · ${requiredColumn.nodeId}.outputs.${requiredColumn.outputPath} 为非空文本` : "通过条件 · 对照本条预期与试跑产物"}</p></div>
            {plan.changes.map((change) => <article key={`${change.nodeId}-${change.key}`}><strong>{change.nodeLabel} · {change.key}</strong><dl><div><dt>原值</dt><dd>{change.beforeLabel || "无"}</dd></div><div><dt>建议值</dt><dd>{change.afterLabel}</dd></div></dl><p>{change.reason}</p></article>)}
            {session.result.application && <div className="p2-repair-status" ref={repairStatus} role="status">
              <div><strong>草稿应用</strong><span>{session.result.application.message}</span></div>
              <div><strong>单条试跑</strong><span>{trialStatus}{session.repair?.trial?.error ? ` · ${session.repair.trial.error}` : ""}</span></div>
              {verificationRun && <div><strong>业务验收</strong><span>{acceptanceStatus}{objectiveCheck && verificationRun.phase !== "running" && <small>实际值：{objectiveCheck.value === undefined ? "未产出该字段" : String(objectiveCheck.value)}</small>}</span></div>}
              {verificationRun && <button className="p2-evidence-link" onClick={() => onViewTrial(verificationRun.id, requiredColumn?.nodeId ?? plan.changes[0]?.nodeId)}>查看本条复验产物<ChevronRight size={14} /></button>}
              {verificationRun?.phase === "passed" && !requiredColumn && <div className="p2-acceptance-actions">{([["passed", "符合预期"], ["failed", "不符合预期"]] as const).map(([value, label]) => <Button key={value} variant="outline" size="sm" aria-pressed={session.acceptance === value} onClick={() => update({ acceptance: value })}>{label}</Button>)}</div>}
            </div>}
            {applied ? <div className="p2-repair-actions">
              {sample && session.repair?.trial?.error && <Button size="sm" onClick={() => apply("retry")}>重试发起试跑</Button>}
              <Button variant="outline" size="sm" disabled={verificationRun?.phase === "running"} onClick={() => apply("undo")}><Undo2 size={14} />撤销本次应用</Button>
            </div> : <Button size="sm" disabled={stale || session.result.application?.state === "undone" || (context.source === "trial" && !sample)} onClick={() => apply("apply")}>{sample ? "应用到草稿并试跑这条" : "应用到草稿"}</Button>}
          </details>}

        </>}
        {index === 0 && session.feedbackEligible && <div className="p2-diagnoser-feedback"><span>本次排查</span>{(["已确认定位", "仍未定位"] as const).map((value) => <button key={value} aria-pressed={session.feedback === value} onClick={() => update({ feedback: value })}>{value}</button>)}</div>}
      </div>
    </div>)}</AiAssistantCard>
  </section>;
}
