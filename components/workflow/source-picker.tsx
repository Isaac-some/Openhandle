"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Layers, Search, X } from "lucide-react";

export type SourceOption = { value: string; nodeId: string; nodeLabel: string; field: string; type: string; compatible: boolean };

export function SourcePicker({ id, field, value, options, onChange, onPreview, allowFixed, allowEmpty, emptyLabel }: {
  id: string; field: string; value: string; options: SourceOption[];
  onChange: (value: string) => void; onPreview: (id: string | null) => void;
  allowFixed: boolean; allowEmpty: boolean; emptyLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<string>();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [rect, setRect] = useState({ top: 0, left: 0, width: 320, maxHeight: 360 });
  const placeMenu = () => {
    if (!trigger.current) return;
    const bounds = trigger.current.getBoundingClientRect();
    const width = Math.max(0, Math.min(window.innerWidth - 16, 348));
    const below = window.innerHeight - bounds.bottom - 14;
    const above = bounds.top - 14;
    const openBelow = below >= 300 || below >= above;
    const height = Math.min(386, openBelow ? below : above);
    setRect({ top: openBelow ? bounds.bottom + 6 : Math.max(8, bounds.top - height - 6), left: Math.max(8, bounds.right - width), width, maxHeight: height });
  };
  const selectPreview = (option?: SourceOption) => {
    setActive(option?.value);
    onPreview(option?.nodeId ?? null);
  };
  const filtered = options.filter((option) => query.trim().toLowerCase().split(/\s+/).every((term) => `${option.nodeLabel} ${option.nodeId} ${option.field} ${option.type}`.toLowerCase().includes(term)));
  const groups = new Map<string, SourceOption[]>();
  for (const option of filtered) {
    const group = groups.get(option.nodeId) ?? [];
    group.push(option);
    groups.set(option.nodeId, group);
  }
  const keys = [...filtered.filter((option) => option.compatible).map((option) => option.value), ...(allowFixed ? ["fixed"] : []), ...(emptyLabel ? ["workflow-input"] : []), ...(allowEmpty ? [""] : [])];
  const optionId = (key: string) => `${id}-option-${encodeURIComponent(key)}`;
  const close = () => { setOpen(false); onPreview(null); };
  const show = () => {
    placeMenu(); setQuery(""); setActive(value); setOpen(true); onPreview(null);
  };
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !menu.current?.contains(event.target) && !trigger.current?.contains(event.target)) {
        setOpen(false); onPreview(null);
      }
    };
    const reposition = (event: Event) => {
      if (event.target instanceof Node && menu.current?.contains(event.target)) return;
      const bounds = trigger.current?.getBoundingClientRect();
      const scroller = trigger.current?.closest(".p2-inspector-scroll")?.getBoundingClientRect();
      if (bounds && scroller && (bounds.bottom <= scroller.top || bounds.top >= scroller.bottom)) {
        setOpen(false); onPreview(null); return;
      }
      placeMenu();
    };
    document.addEventListener("pointerdown", dismiss);
    window.addEventListener("scroll", reposition, true);
    window.addEventListener("resize", reposition);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      window.removeEventListener("scroll", reposition, true);
      window.removeEventListener("resize", reposition);
    };
  }, [open, onPreview]);
  const commit = (next: string) => { if (value !== next || next === "fixed") onChange(next); close(); trigger.current?.focus(); };
  const preview = filtered.find((option) => option.value === active);
  const specialOption = (key: string, label: string) => <button type="button" id={optionId(key)} role="option" tabIndex={-1} aria-selected={value === key} className={active === key ? "highlighted" : ""} onPointerEnter={() => { setActive(key); onPreview(null); }} onClick={() => commit(key)}>{label}{value === key && <Check size={14} />}</button>;

  return <>
    <button ref={trigger} id={id} type="button" className="p2-map-action" aria-label={`映射 ${field}`} aria-haspopup="listbox" aria-expanded={open} onClick={() => open ? close() : show()}>映射</button>
    {open && createPortal(<div ref={menu} className="p2-source-menu" style={rect} onKeyDown={(event) => {
      if (event.key === "Escape") { event.preventDefault(); close(); trigger.current?.focus(); }
      if (event.nativeEvent.isComposing) return;
      if (["ArrowDown", "ArrowUp"].includes(event.key) && keys.length) {
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : -1;
        const index = active === undefined ? -1 : keys.indexOf(active);
        const key = keys[index === -1 ? (step === 1 ? 0 : keys.length - 1) : (index + step + keys.length) % keys.length];
        selectPreview(filtered.find((option) => option.value === key)); setActive(key);
        document.getElementById(optionId(key))?.scrollIntoView({ block: "nearest" });
      }
      if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
        event.preventDefault();
        if (active !== undefined && keys.includes(active)) commit(active);
      }
      if (event.key === "Tab") close();
    }}>
      <div className="p2-source-menu-search"><Search size={15} /><input autoFocus aria-label="搜索上游节点或字段" aria-controls={`${id}-options`} aria-activedescendant={active === undefined || (!preview && !keys.includes(active)) ? undefined : optionId(active)} role="combobox" aria-expanded placeholder="搜索节点、字段、类型或 ID" value={query} onChange={(event) => { setQuery(event.target.value); selectPreview(); }} />{query && <button type="button" tabIndex={-1} aria-label="清空搜索" onClick={() => { setQuery(""); selectPreview(); menu.current?.querySelector("input")?.focus(); }}><X size={14} /></button>}</div>
      <div className="p2-source-options" role="listbox" aria-label="输入来源" id={`${id}-options`}>
        {[...groups].map(([nodeId, group]) => <div key={nodeId} className="p2-source-group" role="group" aria-label={group[0].nodeLabel}>
          <h4><Layers size={13} />{group[0].nodeLabel} / {nodeId} · 输出</h4>
          {group.map((option) => <button type="button" role="option" tabIndex={-1} aria-disabled={!option.compatible} aria-selected={option.value === value} className={active === option.value ? "highlighted" : ""} id={optionId(option.value)} key={option.value} onPointerEnter={() => selectPreview(option)} onClick={() => option.compatible && commit(option.value)}>
            <span><code>{option.field}</code>{option.value === "workflow-input" && <small>从开始节点新增</small>}{!option.compatible && <small>类型或结构不匹配</small>}</span>{option.type && <small>{option.type}</small>}{option.value === value && <Check size={14} />}
          </button>)}
        </div>)}
        {!filtered.length && <p>没有匹配的上游字段</p>}
        {(allowFixed || allowEmpty || emptyLabel) && <div className="p2-source-actions">{allowFixed && specialOption("fixed", "＋ 使用固定值 · 手动填写")}{emptyLabel && specialOption("workflow-input", emptyLabel)}{allowEmpty && specialOption("", "清除已选来源")}</div>}
      </div>
      {preview && <p className="p2-source-path">{preview.value === "workflow-input" ? "校验后新增工作流输入" : "来源预览"} <code>{preview.nodeId}.outputs.{preview.field}</code></p>}
    </div>, document.body)}
  </>;
}
