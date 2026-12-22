import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowDown, ArrowUp, Bookmark, Check, Sparkles, ChevronDown, ChevronRight, Code2, Columns2, Copy, Database, Eye, Image, Info, Layers3, LayoutGrid, Moon, MousePointer2, Plus, Save, Smartphone, Sun, Trash2, Type, RectangleHorizontal, Undo2, Redo2, Workflow } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { runLogicGraph } from "@nova/project-core";
import type { NovaComponent, NovaProject } from "@nova/project-core";
import { assetRepository, projectRepository } from "./lib/projectRepository";
import { CONTAINER_TYPES, countComponents, createLibraryEntry, instantiateComponent, insertionRejection, libraryRejection } from "./lib/componentLibrary";
import { updateNested } from "./lib/previewRuntime";

type Props = { project: NovaProject; theme: "light" | "dark"; onToggleTheme: () => void; onBack: () => void; onOpenLogic: () => void; onOpenData: () => void; onOpenCode: () => void; onOpenPreview: () => void; onOpenAI: () => void };
type ComponentKind = "text" | "button" | "input" | "card" | "column" | "row" | "spacer" | "image";
const library: { type: ComponentKind; label: string; icon: typeof Type; hint: string }[] = [
  { type: "text", label: "Text", icon: Type, hint: "A text element" },
  { type: "button", label: "Button", icon: RectangleHorizontal, hint: "An interactive button" },
  { type: "input", label: "Input field", icon: Type, hint: "A user-editable value" },
  { type: "card", label: "Card", icon: LayoutGrid, hint: "A surfaced container" },
  { type: "column", label: "Column", icon: Columns2, hint: "Vertical layout container" },
  { type: "row", label: "Row", icon: Columns2, hint: "Horizontal layout container" },
  { type: "image", label: "Image", icon: Image, hint: "An image placeholder" },
  { type: "spacer", label: "Spacer", icon: ChevronDown, hint: "Flexible empty space" }
];
const uid = () => globalThis.crypto?.randomUUID?.() ?? `component-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const isContainer = (item: NovaComponent) => ["card", "column", "row"].includes(item.type);
function getSiblingPosition(items: NovaComponent[], id: string | null): { index: number; count: number } | null {
  if (!id) return null;
  const index = items.findIndex(item => item.id === id);
  if (index >= 0) return { index, count: items.length };
  for (const item of items) {
    const nested = getSiblingPosition(item.children ?? [], id);
    if (nested) return nested;
  }
  return null;
}
function countNested(items: NovaComponent[]): number {
  return items.reduce((total, item) => total + 1 + countNested(item.children ?? []), 0);
}
function getNodeDepth(items: NovaComponent[], id: string, depth = 0): number | null {
  for (const item of items) {
    if (item.id === id) return depth;
    const nested = getNodeDepth(item.children ?? [], id, depth + 1);
    if (nested !== null) return nested;
  }
  return null;
}
function findAncestorIds(items: NovaComponent[], id: string, ancestors: string[] = []): string[] | null {
  for (const item of items) {
    if (item.id === id) return ancestors;
    const found = findAncestorIds(item.children ?? [], id, [...ancestors, item.id]);
    if (found) return found;
  }
  return null;
}
function findNested(items: NovaComponent[], id: string | null): NovaComponent | null {
  if (!id) return null;
  for (const item of items) {
    if (item.id === id) return item;
    const found = findNested(item.children ?? [], id);
    if (found) return found;
  }
  return null;
}
function deleteNested(items: NovaComponent[], id: string): NovaComponent[] {
  return items.filter(item => item.id !== id).map(item => item.children ? { ...item, children: deleteNested(item.children, id) } : item);
}
function moveNested(items: NovaComponent[], id: string, delta: number): NovaComponent[] {
  const index = items.findIndex(item => item.id === id);
  if (index >= 0) { const target = index + delta; if (target < 0 || target >= items.length) return items; const next = [...items]; [next[index], next[target]] = [next[target], next[index]]; return next; }
  return items.map(item => item.children ? { ...item, children: moveNested(item.children, id, delta) } : item);
}
function insertAfter(items: NovaComponent[], targetId: string, node: NovaComponent): { items: NovaComponent[]; inserted: boolean } {
  const index = items.findIndex(item => item.id === targetId);
  if (index >= 0) {
    const next = [...items];
    next.splice(index + 1, 0, node);
    return { items: next, inserted: true };
  }
  for (let i = 0; i < items.length; i++) {
    if (!items[i].children?.length) continue;
    const result = insertAfter(items[i].children ?? [], targetId, node);
    if (result.inserted) {
      const next = [...items];
      next[i] = { ...next[i], children: result.items };
      return { items: next, inserted: true };
    }
  }
  return { items, inserted: false };
}
function cloneComponentTree(item: NovaComponent): NovaComponent {
  return { ...item, id: uid(), props: { ...item.props }, ...(item.children ? { children: item.children.map(cloneComponentTree) } : {}) };
}
function containsNode(item: NovaComponent, id: string): boolean {
  return item.id === id || (item.children ?? []).some(child => containsNode(child, id));
}
function subtreeDepth(item: NovaComponent): number {
  const children = item.children ?? [];
  return children.length ? 1 + Math.max(...children.map(subtreeDepth)) : 0;
}
function extractNode(items: NovaComponent[], id: string): { items: NovaComponent[]; node: NovaComponent | null } {
  const index = items.findIndex(item => item.id === id);
  if (index >= 0) {
    const next = [...items];
    const [node] = next.splice(index, 1);
    return { items: next, node };
  }
  for (let i = 0; i < items.length; i++) {
    if (!items[i].children?.length) continue;
    const result = extractNode(items[i].children ?? [], id);
    if (result.node) {
      const next = [...items];
      next[i] = { ...next[i], children: result.items };
      return { items: next, node: result.node };
    }
  }
  return { items, node: null };
}
function insertBefore(items: NovaComponent[], targetId: string, node: NovaComponent): { items: NovaComponent[]; inserted: boolean } {
  const index = items.findIndex(item => item.id === targetId);
  if (index >= 0) {
    const next = [...items];
    next.splice(index, 0, node);
    return { items: next, inserted: true };
  }
  for (let i = 0; i < items.length; i++) {
    if (!items[i].children?.length) continue;
    const result = insertBefore(items[i].children ?? [], targetId, node);
    if (result.inserted) {
      const next = [...items];
      next[i] = { ...next[i], children: result.items };
      return { items: next, inserted: true };
    }
  }
  return { items, inserted: false };
}
function moveBefore(items: NovaComponent[], sourceId: string, targetId: string): NovaComponent[] {
  if (sourceId === targetId) return items;
  const source = findNested(items, sourceId);
  if (!source || containsNode(source, targetId)) return items;
  const extracted = extractNode(items, sourceId);
  if (!extracted.node) return items;
  const inserted = insertBefore(extracted.items, targetId, extracted.node);
  return inserted.inserted ? inserted.items : items;
}
function makeComponent(type: ComponentKind): NovaComponent {
  const defaults: Record<ComponentKind, Record<string, unknown>> = {
    text: { text: "Your headline", color: "#20283b", fontSize: 22, weight: "700", align: "start" },
    button: { text: "Get started", color: "#ffffff", background: "#35446d", fontSize: 14, padding: 14, radius: 12, onClickEvent: "component.click" },
    input: { text: "", value: "", placeholder: "Enter a value…", inputType: "text", color: "#20283b", background: "#ffffff", fontSize: 14, padding: 12, radius: 10, onChangeEvent: "component.change" },
    card: { text: "Card content", color: "#293248", background: "#f4f5fa", padding: 18, radius: 16, gap: 8, childAlign: "stretch", justify: "start" },
    column: { text: "Column container", color: "#526080", background: "#f7f8fc", padding: 14, radius: 12, gap: 8, childAlign: "stretch", justify: "start" },
    row: { text: "Row container", color: "#526080", background: "#f7f8fc", padding: 14, radius: 12, gap: 8, childAlign: "stretch", justify: "start" },
    image: { text: "Image placeholder", color: "#78839a", background: "#edf0f7", height: 128, radius: 14 },
    spacer: { height: 24 }
  };
  return { id: uid(), type, props: defaults[type], ...( ["card", "column", "row"].includes(type) ? { children: [] } : {}) };
}
function LayerTree({ items, selectedId, collapsedIds, onSelect, onToggle, onReorder, depth = 0 }: { items: NovaComponent[]; selectedId: string | null; collapsedIds: Set<string>; onSelect: (id: string) => void; onToggle: (id: string) => void; onReorder: (id: string, direction: -1 | 1) => void; depth?: number }): ReactNode {
  return <>{items.map((item, index) => {
    const hasChildren = Boolean(item.children?.length);
    const collapsed = collapsedIds.has(item.id);
    const title = typeof item.props.text === "string" && item.props.text.trim() ? item.props.text : item.type;
    return <div className="layer-tree-node" key={item.id}>
      <div className={item.id === selectedId ? "layer-row selected" : "layer-row"}>
        <button type="button" className="layer-toggle" style={{ marginLeft: depth * 13 }} disabled={!hasChildren} onClick={() => onToggle(item.id)} aria-label={collapsed ? "Expand layer" : "Collapse layer"}>
          {hasChildren ? (collapsed ? <ChevronRight size={13}/> : <ChevronDown size={13}/>) : <span className="layer-leaf"/>}
        </button>
        <button type="button" className="layer-select" onClick={() => onSelect(item.id)}>
          <span className={"layer-type-icon layer-" + item.type}>{item.type === "text" ? <Type size={13}/> : item.type === "image" ? <Image size={13}/> : item.type === "button" ? <RectangleHorizontal size={13}/> : <LayoutGrid size={13}/>}</span>
          <span className="layer-name">{title}</span><small>{item.type}</small>
        </button>
        <span className="layer-reorder">
          <button type="button" disabled={index === 0} onClick={() => onReorder(item.id, -1)} aria-label={"Move " + title + " up"} title="Move up"><ArrowUp size={12}/></button>
          <button type="button" disabled={index === items.length - 1} onClick={() => onReorder(item.id, 1)} aria-label={"Move " + title + " down"} title="Move down"><ArrowDown size={12}/></button>
        </span>
      </div>
      {hasChildren && !collapsed ? <LayerTree items={item.children ?? []} selectedId={selectedId} collapsedIds={collapsedIds} onSelect={onSelect} onToggle={onToggle} onReorder={onReorder} depth={depth + 1}/> : null}
    </div>;
  })}</>;
}
export function PreviewComponent({ component, selectedId, onSelect, onActivate, onInputChange, onMove, onDragStart, onDragEnd, draggedId, assets, inRow = false, previewMode = false }: { component: NovaComponent; selectedId: string | null; onSelect: (id: string) => void; onActivate: (component: NovaComponent) => void; onInputChange: (component: NovaComponent, value: string) => void; onMove: (sourceId: string, targetId: string) => void; onDragStart: (id: string) => void; onDragEnd: () => void; draggedId: string | null; assets: Record<string, string>; inRow?: boolean; previewMode?: boolean }) {
  const p = component.props;
  const [inputValue, setInputValue] = useState(String(p.value ?? ""));
  useEffect(() => setInputValue(String(p.value ?? "")), [p.value]);
  const style: CSSProperties = {
    color: typeof p.color === "string" ? p.color : undefined,
    opacity: typeof p.opacity === "number" ? p.opacity : 1,
    border: typeof p.borderColor === "string" && Number(p.borderWidth ?? 0) > 0 ? `${Number(p.borderWidth)}px solid ${p.borderColor}` : undefined,
    boxShadow: p.shadow === "soft" ? "0 3px 12px rgba(30,42,70,.12)" : p.shadow === "medium" ? "0 7px 22px rgba(30,42,70,.18)" : p.shadow === "strong" ? "0 12px 30px rgba(30,42,70,.24)" : "none",
    background: typeof p.background === "string" ? p.background : undefined,
    fontSize: typeof p.fontSize === "number" ? p.fontSize : undefined,
    fontWeight: Number(p.weight ?? 500),
    lineHeight: typeof p.lineHeight === "number" ? p.lineHeight : 1.3,
    letterSpacing: typeof p.letterSpacing === "number" ? `${p.letterSpacing}px` : undefined,
    fontStyle: p.italic === true ? "italic" : "normal",
    textDecoration: p.decoration === "underline" ? "underline" : p.decoration === "line-through" ? "line-through" : "none",
    padding: typeof p.padding === "number" ? p.padding : undefined,
    borderRadius: typeof p.radius === "number" ? p.radius : undefined,
    textAlign: p.align === "center" ? "center" : p.align === "end" ? "right" : "left",
    minHeight: typeof p.height === "number" ? p.height : undefined,
    // The wrapper owns the selected width mode; the control fills that wrapper.
    width: p.widthMode === "fit" ? "fit-content" : "100%",
    gap: typeof p.gap === "number" ? p.gap : undefined,
    alignItems: p.childAlign === "center" ? "center" : p.childAlign === "end" ? "flex-end" : "stretch",
    justifyContent: p.justify === "center" ? "center" : p.justify === "end" ? "flex-end" : p.justify === "between" ? "space-between" : "flex-start"
  };
  const label = typeof p.text === "string" ? p.text : component.type;
  const widthMode = p.widthMode === "percent" || p.widthMode === "fit" ? p.widthMode : "fill";
  const wrapperStyle: CSSProperties = inRow
    ? widthMode === "percent" ? { flex: "0 1 auto", width: `${Number(p.width ?? 100)}%` } : widthMode === "fit" ? { flex: "0 0 auto", width: "fit-content" } : { flex: "1 1 0", minWidth: 0 }
    : { width: widthMode === "percent" ? `${Number(p.width ?? 100)}%` : widthMode === "fit" ? "fit-content" : "100%" };
  return <div style={wrapperStyle} className={"preview-node-wrap" + (component.id === selectedId ? " node-selected" : "") + (component.id === draggedId ? " is-dragging" : "")} draggable={!previewMode} onDragStart={previewMode ? undefined : event => { event.stopPropagation(); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", component.id); onDragStart(component.id); }} onDragEnd={previewMode ? undefined : onDragEnd} onDragOver={previewMode ? undefined : event => { event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = "move"; }} onDrop={previewMode ? undefined : event => { event.preventDefault(); event.stopPropagation(); const sourceId = event.dataTransfer.getData("text/plain"); if (sourceId) onMove(sourceId, component.id); onDragEnd(); }}>
    {component.type === "input" ? <input type={["text","email","number","password","tel","url"].includes(String(p.inputType)) ? String(p.inputType) : "text"} aria-label={typeof p.accessibilityLabel === "string" && p.accessibilityLabel.trim() ? p.accessibilityLabel : String(p.placeholder ?? "Input field")} className={"preview-element input" + (component.id === selectedId ? " is-selected" : "")} style={style} value={inputValue} placeholder={String(p.placeholder ?? "")} onFocus={() => onSelect(component.id)} onChange={event => { const value = event.target.value; setInputValue(value); if (!previewMode) onSelect(component.id); onInputChange(component, value); }}/> : <button type="button" aria-label={typeof p.accessibilityLabel === "string" && p.accessibilityLabel.trim() ? p.accessibilityLabel : label} className={"preview-element " + component.type + (component.id === selectedId ? " is-selected" : "")} aria-pressed={component.id === selectedId} style={style} onClick={() => { if (!previewMode) onSelect(component.id); onActivate(component); }}>
      {component.type === "image" ? (assets[String(p.assetId ?? "")] ? <img className="preview-image-asset" src={assets[String(p.assetId)]} alt={typeof p.accessibilityLabel === "string" ? p.accessibilityLabel : label} style={{ objectFit: p.imageFit === "contain" ? "contain" : p.imageFit === "fill" ? "fill" : "cover" }}/> : <span className="image-placeholder"><Image size={24}/><small>{label}</small></span>) : component.type === "spacer" ? <span className="spacer-hint">Spacer · {String(p.height ?? 24)} px</span> : label}
    </button>}
    {component.children?.length ? <div className={"nested-preview " + component.type} style={{ gap: typeof p.gap === "number" ? p.gap : 8, alignItems: p.childAlign === "center" ? "center" : p.childAlign === "end" ? "flex-end" : "stretch", justifyContent: p.justify === "center" ? "center" : p.justify === "end" ? "flex-end" : p.justify === "between" ? "space-between" : "flex-start" }}>{component.children.map(child => <PreviewComponent key={child.id} component={child} selectedId={selectedId} onSelect={onSelect} onActivate={onActivate} onInputChange={onInputChange} onMove={onMove} onDragStart={onDragStart} onDragEnd={onDragEnd} draggedId={draggedId} assets={assets} inRow={component.type === "row"} previewMode={previewMode}/>)}</div> : null}
    {isContainer(component) && !component.children?.length ? <div className="nested-empty">{previewMode ? "Empty container" : "Empty container · add elements from properties"}</div> : null}
  </div>;
}
export default function VisualEditor({ project: initialProject, theme, onToggleTheme, onBack, onOpenLogic, onOpenData, onOpenCode, onOpenPreview, onOpenAI }: Props) {
  const [project, setProject] = useState(initialProject);
  const pastRef = useRef<NovaProject[]>([]);
  const futureRef = useRef<NovaProject[]>([]);
  const [activePageId, setActivePageId] = useState(initialProject.pages[0]?.id ?? "");
  const [selectedId, setSelectedId] = useState<string | null>(initialProject.pages[0]?.components[0]?.id ?? null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(true);
  const [notice, setNotice] = useState("");
  const [zoom, setZoom] = useState(100);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [collapsedLayerIds, setCollapsedLayerIds] = useState<Set<string>>(new Set());
  const [libraryName, setLibraryName] = useState("");
  const [assetUrls, setAssetUrls] = useState<Record<string, string>>({});
  const [assetSizes, setAssetSizes] = useState<Record<string, number>>({});
  const [assetBusy, setAssetBusy] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const pendingAssetDeletionRef = useRef<Set<string>>(new Set());
  const projectRef = useRef(initialProject);
  const revisionRef = useRef(0);
  const autoSaveRevisionRef = useRef(-1);
  const savePromiseRef = useRef<Promise<boolean> | null>(null);
  useEffect(() => {
    let active = true;
    const urls: Record<string, string> = {};
    const sizes: Record<string, number> = {};
    const load = async () => {
      for (const resource of project.resources.filter(item => item.kind === "image")) {
        const blob = await assetRepository.get(resource.id).catch(() => null);
        if (!active) break;
        if (blob) { urls[resource.id] = URL.createObjectURL(blob); sizes[resource.id] = blob.size; }
      }
      if (active) { setAssetUrls(urls); setAssetSizes(sizes); } else Object.values(urls).forEach(URL.revokeObjectURL);
    };
    void load();
    return () => { active = false; Object.values(urls).forEach(URL.revokeObjectURL); };
  }, [project.id, project.resources]);
  function updateProject(next: NovaProject | ((current: NovaProject) => NovaProject)) {
    const current = projectRef.current;
    const updated = typeof next === "function" ? next(current) : next;
    if (updated === current) return;
    pastRef.current = [...pastRef.current, current].slice(-100);
    futureRef.current = [];
    projectRef.current = updated;
    revisionRef.current += 1;
    setProject(updated);
    setSaved(false);
  }
  function selectComponent(id: string) {
    const ancestors = findAncestorIds((projectRef.current.pages.find(item => item.id === activePageId)?.components ?? []), id);
    if (ancestors) setCollapsedLayerIds(current => { const next = new Set(current); ancestors.forEach(parentId => next.delete(parentId)); return next; });
    setSelectedId(id);
  }
  function activateComponent(component: NovaComponent) {
    const pageGraph = projectRef.current.logicGraphs?.find(item => item.scope === "page" && item.pageId === activePageId);
    if (!pageGraph) return;
    const defaultEvent = component.type === "button" ? "component.click" : "component.tap";
    const eventName = typeof component.props.onClickEvent === "string" && component.props.onClickEvent.trim() ? component.props.onClickEvent.trim() : defaultEvent;
    const result = runLogicGraph(pageGraph, { eventName, payload: { componentId: component.id, componentType: component.type, pageId: activePageId, text: typeof component.props.text === "string" ? component.props.text : "" }, variables: projectRef.current.variables ?? {} });
    applyLogicResult(result);
  }
  function changeComponent(component: NovaComponent, value: string) {
    const pageGraph = projectRef.current.logicGraphs?.find(item => item.scope === "page" && item.pageId === activePageId);
    if (!pageGraph) return;
    const configured = component.props.onChangeEvent;
    const eventName = typeof configured === "string" && configured.trim() ? configured.trim() : "component.change";
    const result = runLogicGraph(pageGraph, { eventName, payload: { componentId: component.id, componentType: component.type, pageId: activePageId, value, text: value }, variables: projectRef.current.variables ?? {} });
    applyLogicResult(result);
  }
  function applyLogicResult(initialResult: ReturnType<typeof runLogicGraph>, initialPageId = activePageId) {
    let result = initialResult;
    let pageId = initialPageId;
    let transitions = 0;
    let finalDestination: NovaProject["pages"][number] | undefined;
    const messages: string[] = [];
    const warnings: string[] = [];
    while (true) {
      const componentUpdates = result.effects.filter(effect => effect.type === "set_component_property");
      const navigation = result.effects.filter(effect => effect.type === "navigate").slice(-1)[0];
      const destination = navigation ? projectRef.current.pages.find(page => page.id === navigation.pageId) : undefined;
      if (navigation && !destination) warnings.push("Navigation blocked: destination page does not exist in this project.");
      const currentProject = projectRef.current;
      const previousVariables = currentProject.variables ?? {};
      const nextVariables = { ...result.variables };
      const previousRouteParams = currentProject.routeParams ?? {};
      const nextRouteParams = navigation && destination ? { ...navigation.params } : previousRouteParams;
      const variablesChanged = JSON.stringify(previousVariables) !== JSON.stringify(nextVariables);
      const routeParamsChanged = JSON.stringify(previousRouteParams) !== JSON.stringify(nextRouteParams);
      if (componentUpdates.length || variablesChanged || routeParamsChanged) {
        updateProject(current => ({
          ...current,
          variables: nextVariables,
          routeParams: nextRouteParams,
          pages: current.pages.map(page => page.id === pageId ? {
            ...page,
            components: componentUpdates.reduce((items, effect) => effect.type === "set_component_property" ? updateNested(items, effect.componentId, item => ({ ...item, props: { ...item.props, [effect.property]: effect.value } })) : items, page.components)
          } : page),
          updatedAt: new Date().toISOString()
        }));
      }
      messages.push(...result.effects.filter(effect => effect.type === "show_message").map(effect => effect.message).filter(Boolean));
      warnings.push(...result.warnings);
      if (!destination) {
        if (!componentUpdates.length && !variablesChanged && !routeParamsChanged && navigation) warnings.push("The requested page could not be opened.");
        break;
      }
      finalDestination = destination;
      pageId = destination.id;
      transitions += 1;
      if (transitions >= 8) {
        warnings.push("Page lifecycle stopped after 8 navigation transitions to prevent a navigation loop.");
        break;
      }
      const destinationGraph = projectRef.current.logicGraphs?.find(graph => graph.scope === "page" && graph.pageId === destination.id);
      if (!destinationGraph) break;
      const openResult = runLogicGraph(destinationGraph, {
        eventName: "screen.open",
        payload: { pageId: destination.id, route: destination.route },
        variables: projectRef.current.variables ?? {},
        routeParams: projectRef.current.routeParams ?? {}
      });
      if (!openResult.trace.length) break;
      result = openResult;
    }
    if (finalDestination) { setActivePageId(finalDestination.id); setSelectedId(null); setNotice("Opened " + finalDestination.name + ". Read incoming parameters with $route.name."); }
    if (messages.length) setNotice(messages.join(" · "));
    else if (warnings.length) setNotice(warnings[0]);
    else if (!finalDestination && initialResult.effects.some(effect => effect.type === "set_component_property" || effect.type === "navigate" || effect.type === "show_message")) {
      const count = initialResult.effects.filter(effect => effect.type === "set_component_property").length;
      setNotice(String(count) + " UI update(s) · " + String(Object.keys(projectRef.current.variables ?? {}).length) + " shared variable(s) saved.");
    }
  }
  function toggleLayer(id: string) {
    setCollapsedLayerIds(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }
  function undo() {
    const previous = pastRef.current[pastRef.current.length - 1];
    if (!previous) return;
    pastRef.current = pastRef.current.slice(0, -1);
    futureRef.current = [projectRef.current, ...futureRef.current].slice(0, 100);
    projectRef.current = previous;
    revisionRef.current += 1;
    setProject(previous);
    if (!previous.pages.some(item => item.id === activePageId)) setActivePageId(previous.pages[0]?.id ?? "");
    setSaved(false);
    setSelectedId(null);
  }
  function redo() {
    const next = futureRef.current[0];
    if (!next) return;
    futureRef.current = futureRef.current.slice(1);
    pastRef.current = [...pastRef.current, projectRef.current].slice(-100);
    projectRef.current = next;
    revisionRef.current += 1;
    setProject(next);
    if (!next.pages.some(item => item.id === activePageId)) setActivePageId(next.pages[0]?.id ?? "");
    setSaved(false);
    setSelectedId(null);
  }
  const page = project.pages.find(item => item.id === activePageId) ?? project.pages[0];
  const components = page?.components ?? [];
  const selected = useMemo(() => findNested(components, selectedId), [components, selectedId]);
  const selectedPosition = useMemo(() => getSiblingPosition(components, selectedId), [components, selectedId]);
  const totalElements = useMemo(() => countNested(components), [components]);
  function updatePageSetting(key: "backgroundColor", value: string): void;
  function updatePageSetting(key: "contentPadding", value: number): void;
  function updatePageSetting(key: "scrollable", value: boolean): void;
  function updatePageSetting(key: "backgroundColor" | "contentPadding" | "scrollable", value: string | number | boolean) {
    if (!page) return;
    updateProject(current => ({
      ...current,
      pages: current.pages.map(item => {
        if (item.id !== page.id) return item;
        const settings = { ...item.settings };
        if (key === "backgroundColor") settings.backgroundColor = value as string;
        else if (key === "contentPadding") settings.contentPadding = value as number;
        else settings.scrollable = value as boolean;
        return { ...item, settings };
      }),
      updatedAt: new Date().toISOString()
    }));
  }
  function updateComponents(change: NovaComponent[] | ((current: NovaComponent[]) => NovaComponent[])) {
    updateProject(current => {
      const currentPage = current.pages.find(item => item.id === activePageId);
      if (!currentPage) return current;
      const next = typeof change === "function" ? change(currentPage.components) : change;
      if (next === currentPage.components) return current;
      return { ...current, pages: current.pages.map(item => item.id === activePageId ? { ...item, components: next } : item), updatedAt: new Date().toISOString() };
    });
  }
  useEffect(() => {
    function warnBeforeLeaving(event: BeforeUnloadEvent) {
      if (saved && !saving) return;
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [saved, saving]);
  useEffect(() => {
    function handleHistoryShortcut(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      const isUndo = key === "z" && !event.shiftKey;
      const isRedo = (key === "z" && event.shiftKey) || (key === "y" && !event.shiftKey);
      if (!isUndo && !isRedo) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
      event.preventDefault();
      if (isRedo) redo();
      else undo();
    }
    window.addEventListener("keydown", handleHistoryShortcut);
    return () => window.removeEventListener("keydown", handleHistoryShortcut);
  }, [project, activePageId]);
  function addPage() {
    if (project.pages.length >= 200) { setNotice("This project has reached the 200-page limit."); return; }
    const index = project.pages.length + 1;
    let routeIndex = index;
    while (project.pages.some(item => item.route === `/page-${routeIndex}`)) routeIndex += 1;
    const nextPage = { id: uid(), name: `Page ${index}`, route: `/page-${routeIndex}`, components: [] as NovaComponent[] };
    updateProject(current => ({ ...current, pages: [...current.pages, nextPage], updatedAt: new Date().toISOString() }));
    setActivePageId(nextPage.id); setSelectedId(null); setSaved(false);
  }
  function renamePage() {
    if (!page) return;
    const nextName = window.prompt("Page name", page.name);
    if (!nextName?.trim()) return;
    if (nextName.trim().length > 120) { setNotice("Page names must be 120 characters or fewer."); return; }
    updateProject(current => ({ ...current, pages: current.pages.map(item => item.id === page.id ? { ...item, name: nextName.trim() } : item), updatedAt: new Date().toISOString() }));
  }
  function removePage() {
    if (!page || project.pages.length <= 1) return;
    if (!window.confirm(`Delete page “${page.name}”?`)) return;
    const remaining = project.pages.filter(item => item.id !== page.id);
    updateProject(current => ({ ...current, pages: remaining, updatedAt: new Date().toISOString() }));
    setActivePageId(remaining[0].id); setSelectedId(null); setSaved(false);
  }
  function add(type: ComponentKind, parentId?: string) {
    const projectElementCount = projectRef.current.pages.reduce((total, item) => total + countNested(item.components), 0);
    if (projectElementCount >= 5000) { setNotice("This project has reached the 5000-element limit."); return; }
    if (parentId) {
      const parentDepth = getNodeDepth((projectRef.current.pages.find(item => item.id === activePageId)?.components ?? []), parentId);
      if (parentDepth === null || parentDepth >= 64) { setNotice("The maximum component nesting depth is 64 levels."); return; }
    }
    const item = makeComponent(type);
    updateComponents(current => parentId ? updateNested(current, parentId, parent => ({ ...parent, children: [...(parent.children ?? []), item] })) : [...current, item]);
    setSelectedId(item.id);
  }
  const savedLibrary = project.componentLibrary ?? [];
  function saveSelectedToLibrary() {
    const target = selected;
    const rejection = libraryRejection(project.componentLibrary, libraryName, target);
    if (rejection) { setNotice(rejection); return; }
    const entry = createLibraryEntry(libraryName, target!, uid, new Date().toISOString());
    updateProject(current => ({ ...current, componentLibrary: [...(current.componentLibrary ?? []), entry], updatedAt: new Date().toISOString() }));
    setLibraryName("");
    setSaved(false);
    setNotice(`Saved “${entry.name}” to the component library.`);
  }
  function removeLibraryEntry(entryId: string) {
    updateProject(current => ({ ...current, componentLibrary: (current.componentLibrary ?? []).filter(item => item.id !== entryId), updatedAt: new Date().toISOString() }));
    setSaved(false);
  }
  function insertLibraryEntry(entryId: string) {
    const entry = savedLibrary.find(item => item.id === entryId);
    if (!entry) return;
    const parent = selected && CONTAINER_TYPES.has(selected.type) ? selected : null;
    const parentDepth = parent ? getNodeDepth(components, parent.id) : null;
    if (parent && parentDepth === null) { setNotice("The selected container is no longer on this screen."); return; }
    const existingCount = projectRef.current.pages.reduce((total, item) => total + countNested(item.components), 0);
    const rejection = insertionRejection(entry.component, existingCount, parentDepth);
    if (rejection) { setNotice(rejection); return; }
    const clone = instantiateComponent(entry.component, uid);
    updateComponents(current => parent ? updateNested(current, parent.id, node => ({ ...node, children: [...(node.children ?? []), clone] })) : [...current, clone]);
    setSelectedId(clone.id);
    setSaved(false);
    setNotice(`Inserted “${entry.name}”${parent ? " into the selected container" : " on this screen"}.`);
  }
  function handleDropBefore(sourceId: string, targetId: string) {
    if (sourceId === targetId) return;
    const currentComponents = projectRef.current.pages.find(item => item.id === activePageId)?.components ?? [];
    const source = findNested(currentComponents, sourceId);
    const targetDepth = getNodeDepth(currentComponents, targetId);
    if (!source || targetDepth === null) { setDraggedId(null); return; }
    if (containsNode(source, targetId)) {
      setNotice("An element cannot be moved inside its own nested content.");
      setDraggedId(null);
      return;
    }
    if (targetDepth + subtreeDepth(source) > 64) {
      setNotice("This move would exceed the maximum nesting depth of 64 levels.");
      setDraggedId(null);
      return;
    }
    updateComponents(current => moveBefore(current, sourceId, targetId));
    setSelectedId(sourceId);
    setDraggedId(null);
  }
  function updateProp(key: string, value: unknown) {
    if (!selectedId) return;
    updateComponents(current => updateNested(current, selectedId, item => ({ ...item, props: { ...item.props, [key]: value } })));
  }
  function move(direction: -1 | 1) {
    if (!selectedId) return;
    updateComponents(current => moveNested(current, selectedId, direction));
  }
  function duplicateSelected() {
    if (!selected) return;
    const currentComponents = projectRef.current.pages.find(item => item.id === activePageId)?.components ?? [];
    const selectedDepth = getNodeDepth(currentComponents, selected.id);
    if (selectedDepth === null || selectedDepth + subtreeDepth(selected) > 64) {
      setNotice("This duplicate would exceed the maximum nesting depth of 64 levels.");
      return;
    }
    const duplicatedCount = countNested([selected]);
    const projectElementCount = projectRef.current.pages.reduce((total, item) => total + countNested(item.components), 0);
    if (projectElementCount + duplicatedCount > 5000) { setNotice("This project has reached the 5000-element limit."); return; }
    const duplicate = cloneComponentTree(selected);
    updateComponents(current => { const result = insertAfter(current, selected.id, duplicate); return result.inserted ? result.items : current; });
    selectComponent(duplicate.id);
  }
  function countAssetUsage(assetId: string): number {
    const count = (items: NovaComponent[]): number => items.reduce((total, item) =>
      total + (item.props.assetId === assetId ? 1 : 0) + count(item.children ?? []), 0);
    return projectRef.current.pages.reduce((total, page) => total + count(page.components), 0);
  }
  function renameAsset(assetId: string, currentName: string) {
    const next = window.prompt("Image name", currentName);
    if (!next?.trim()) return;
    const name = next.trim().slice(0, 160);
    updateProject(current => ({ ...current, resources: current.resources.map(resource => resource.id === assetId ? { ...resource, name } : resource), updatedAt: new Date().toISOString() }));
    setNotice("Image name updated.");
  }
  async function deleteAsset(assetId: string, name: string) {
    const usage = countAssetUsage(assetId);
    if (usage > 0) { setNotice(`This image is used by ${usage} element(s). Remove it from those elements before deleting it.`); return; }
    if (!window.confirm(`Delete “${name}” from this project's image library?`)) return;
    pendingAssetDeletionRef.current.add(assetId);
    updateProject(current => ({ ...current, resources: current.resources.filter(resource => resource.id !== assetId), updatedAt: new Date().toISOString() }));
    setNotice("Image removed from the project library. Its file will be deleted after you leave the editor; Undo can restore it until then.");
  }
  async function uploadImage(file?: File) {
    if (!file || !selected || selected.type !== "image") return;
    if (projectRef.current.resources.length >= 1000) { setNotice("This project has reached the 1000-resource limit. Remove an unused image before adding another."); return; }
    if (file.size <= 0) { setNotice("The selected image file is empty."); return; }
    if (!["image/png","image/jpeg","image/webp","image/gif","image/avif"].includes(file.type)) { setNotice("Choose a PNG, JPEG, WebP, GIF or AVIF image."); return; }
    if (file.size > 15 * 1024 * 1024) { setNotice("Images must be 15 MB or smaller."); return; }
    const targetId = selected.id;
    const targetPageId = activePageId;
    setAssetBusy(true); setNotice("");
    const id = uid();
    try {
      await assetRepository.save(id, file);
      const targetPage = projectRef.current.pages.find(item => item.id === targetPageId);
      const targetComponent = targetPage ? findNested(targetPage.components, targetId) : null;
      if (!targetComponent || targetComponent.type !== "image") {
        await assetRepository.remove(id);
        throw new Error("The image element changed before the file finished loading. Select it again and retry.");
      }
      const resource = { id, kind: "image" as const, name: file.name.slice(0, 160), path: `indexeddb://assets/${id}` };
      updateProject(current => ({
        ...current,
        resources: [...current.resources, resource],
        pages: current.pages.map(item => item.id === targetPageId
          ? { ...item, components: updateNested(item.components, targetId, component => ({ ...component, props: { ...component.props, assetId: id, text: file.name.replace(/\.[^.]+$/, "") } })) }
          : item),
        updatedAt: new Date().toISOString()
      }));
      setNotice("Image added to this device's local asset library.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not store this image."); }
    finally { setAssetBusy(false); if (imageInputRef.current) imageInputRef.current.value = ""; }
  }
  function clearImage() {
    if (!selected || selected.type !== "image") return;
    updateComponents(current => updateNested(current, selected.id, item => {
      const props = { ...item.props };
      delete props.assetId;
      return { ...item, props };
    }));
    setNotice("Image removed from this element. The original remains in the project's local asset library.");
  }
  function save(): Promise<boolean> {
    if (savePromiseRef.current) return savePromiseRef.current;
    const task = (async () => {
      setSaving(true); setNotice("");
      try {
        let persistedRevision = -1;
        do {
          const snapshot = projectRef.current;
          persistedRevision = revisionRef.current;
          await projectRepository.save({ ...snapshot, updatedAt: new Date().toISOString() });
        } while (persistedRevision !== revisionRef.current);
        setSaved(true);
        setNotice("All changes saved on this device.");
        return true;
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "Could not save this project.");
        return false;
      } finally {
        setSaving(false);
        savePromiseRef.current = null;
      }
    })();
    savePromiseRef.current = task;
    return task;
  }
  useEffect(() => {
    if (saved || saving) return;
    const revision = revisionRef.current;
    if (autoSaveRevisionRef.current === revision) return;
    const timer = window.setTimeout(() => {
      if (revisionRef.current !== revision) return;
      autoSaveRevisionRef.current = revision;
      void save();
    }, 900);
    return () => window.clearTimeout(timer);
  }, [project, saved, saving]);
  async function goBack() {
    if ((!saved || saving) && !(await save())) return;
    const retainedIds = new Set(projectRef.current.resources.filter(resource => resource.kind === "image").map(resource => resource.id));
    const deletions = [...pendingAssetDeletionRef.current].filter(id => !retainedIds.has(id));
    const results = await Promise.all(deletions.map(id => assetRepository.remove(id).then(() => true).catch(() => false)));
    const failedIds = deletions.filter((_, index) => !results[index]);
    pendingAssetDeletionRef.current = new Set(failedIds);
    if (failedIds.length) {
      setNotice("Project is saved, but some unused image files could not be deleted. Retry Back to finish cleanup.");
      return;
    }
    onBack();
  }
  return <main className="editor-shell">
    <header className="editor-topbar">
      <button className="editor-back" onClick={() => void goBack()} aria-label="Back to projects"><ArrowLeft size={18}/></button>
      <div className="editor-project-title"><span className="editor-brand">NOVA <b>STUDIO</b></span><i/> <strong>{project.name}</strong></div>
      <div className="editor-actions"><button className="logic-open-button" onClick={async () => { const ok = await save(); if (ok) onOpenPreview(); }}><Eye size={14}/> Preview</button><button className="logic-open-button" onClick={async () => { const ok = await save(); if (ok) onOpenLogic(); }}><Workflow size={14}/> Logic</button><button className="logic-open-button" onClick={async () => { const ok = await save(); if (ok) onOpenData(); }}><Database size={14}/> Data</button><button className="logic-open-button" onClick={async () => { const ok = await save(); if (ok) onOpenCode(); }}><Code2 size={14}/> Code</button><button className="logic-open-button" onClick={async () => { const ok = await save(); if (ok) onOpenAI(); }}><Sparkles size={14}/> AI</button><button className="history-button theme-toggle" onClick={onToggleTheme} aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"} aria-pressed={theme === "dark"} title={theme === "dark" ? "Light theme" : "Dark theme"}>{theme === "dark" ? <Sun size={15}/> : <Moon size={15}/>}</button><button className="history-button" onClick={undo} disabled={pastRef.current.length === 0} aria-label="Undo" title="Undo"><Undo2 size={15}/></button><button className="history-button" onClick={redo} disabled={futureRef.current.length === 0} aria-label="Redo" title="Redo"><Redo2 size={15}/></button><span className={saved ? "save-state" : "save-state unsaved"} role="status" aria-live="polite">{saved ? <Check size={13}/> : <span className="unsaved-dot"/>}{saved ? "Saved" : "Unsaved"}</span><button className="editor-save" onClick={() => void save()} disabled={saving}><Save size={15}/>{saving ? "Saving…" : "Save"}</button></div>
    </header>
    <div className="editor-heading"><div><span className="editor-kicker">VISUAL DESIGN STUDIO / {String(project.pages.findIndex(item => item.id === page?.id) + 1).padStart(2, "0")}</span><h1>{page?.name ?? "New page"}</h1><p>Build your screen by adding elements, then select any element to edit its properties.</p></div><div className="device-chip"><Smartphone size={15}/> Phone canvas <span>·</span> Browser preview</div></div>
    <div className="page-strip"><div className="page-strip-label"><span className="editor-kicker">SCREENS</span><b>{project.pages.length} pages</b></div><div className="page-tabs">{project.pages.map((item, index) => <button key={item.id} className={item.id === page?.id ? "page-tab active" : "page-tab"} aria-current={item.id === page?.id ? "page" : undefined} onClick={() => { setActivePageId(item.id); setSelectedId(null); }}><span>{String(index + 1).padStart(2, "0")}</span>{item.name}</button>)}<button className="add-page-button" onClick={addPage}><Plus size={14}/> Add page</button></div><div className="page-actions"><button onClick={renamePage} disabled={!page}>Rename</button><button onClick={removePage} disabled={project.pages.length <= 1}>Delete</button></div></div>
    <div className="editor-layout">
      <section className="editor-library">
        <div className="panel-heading"><div><span className="editor-kicker">BUILD</span><h2>Components</h2></div><span className="component-count">{totalElements} added</span></div>
        <div className="component-library">{library.map(item => { const Icon = item.icon; return <button className="library-item" key={item.type} onClick={() => add(item.type)}><span className="library-icon"><Icon size={17}/></span><span><b>{item.label}</b><small>{item.hint}</small></span><Plus size={15} className="library-add"/></button>; })}</div>
        <div className="library-note"><Layers3 size={16}/><span>Elements are stored in your project model and can be edited at any time.</span></div>
        <div className="saved-library">
          <div className="layer-panel-heading"><div><span className="editor-kicker">SAVED</span><b>My library</b></div><span>{savedLibrary.length}</span></div>
          <form className="saved-library-form" onSubmit={event => { event.preventDefault(); saveSelectedToLibrary(); }}>
            <input aria-label="Library component name" value={libraryName} maxLength={80} placeholder={selected ? "Name this element…" : "Select an element first"} onChange={event => setLibraryName(event.target.value)}/>
            <button type="submit" disabled={!selected || !libraryName.trim()} title={selected ? "Save the selected element for reuse" : "Select an element on the canvas first"}><Bookmark size={13}/> Save</button>
          </form>
          {savedLibrary.length ? <ul className="saved-library-list">{savedLibrary.map(entry => <li key={entry.id}>
            <button className="saved-library-item" onClick={() => insertLibraryEntry(entry.id)} title={`Insert ${entry.name}`}>
              <Bookmark size={13}/><span><b>{entry.name}</b><small>{countComponents(entry.component)} {countComponents(entry.component) === 1 ? "element" : "elements"}</small></span><Plus size={14} className="library-add"/>
            </button>
            <button className="saved-library-delete" aria-label={`Delete ${entry.name}`} onClick={() => removeLibraryEntry(entry.id)}><Trash2 size={13}/></button>
          </li>)}</ul> : <p className="layer-empty">No saved components yet. Select an element, name it and save it for reuse.</p>}
        </div>
        <div className="layer-panel">
          <div className="layer-panel-heading"><div><span className="editor-kicker">HIERARCHY</span><b>Layers</b></div><span>{totalElements}</span></div>
          {components.length ? <div className="layer-tree"><LayerTree items={components} selectedId={selectedId} collapsedIds={collapsedLayerIds} onSelect={selectComponent} onToggle={toggleLayer} onReorder={(id, direction) => { setSelectedId(id); updateComponents(current => moveNested(current, id, direction)); }}/></div> : <div className="layer-empty">Your screen has no layers yet.</div>}
        </div>
      </section>
      <section className="editor-canvas-panel">
        <div className="canvas-toolbar"><div><span className="editor-kicker">CANVAS</span><b>Screen preview</b></div><div className="canvas-zoom"><Eye size={14}/><input aria-label="Preview zoom" type="range" min="65" max="125" step="5" value={zoom} onChange={e => setZoom(Number(e.target.value))}/><span>{zoom}%</span></div></div>
        <div className="canvas-stage"><div className="phone-frame" style={{ transform: `scale(${zoom / 100})`, transformOrigin: "top center", marginBottom: `${(zoom - 100) * 5.9}px` }}><div className="phone-camera"/><div className="phone-screen" style={{ backgroundColor: page?.settings?.backgroundColor ?? "#ffffff" }}><div className="preview-status"><span>9:41</span><span>•••　▰</span></div><div className="preview-appbar"><span>{page?.name ?? project.name}</span><span>⋯</span></div><div className="preview-content" style={{ padding: page?.settings?.contentPadding ?? 14, overflowY: page?.settings?.scrollable === false ? "hidden" : "auto" }}>{components.length === 0 ? <div className="canvas-empty"><span><MousePointer2 size={21}/></span><b>Your screen starts here</b><small>Add a component from the left panel to begin designing.</small></div> : components.map(component => <PreviewComponent key={component.id} component={component} selectedId={selectedId} onSelect={selectComponent} onActivate={activateComponent} onInputChange={changeComponent} onMove={handleDropBefore} onDragStart={setDraggedId} onDragEnd={() => setDraggedId(null)} draggedId={draggedId} assets={assetUrls}/>)}</div><div className="preview-nav"><i/><i/><i/></div></div></div></div>
        <div className="canvas-footer"><span><span className="canvas-dot"/> Preview updates as you edit</span><span>{totalElements} elements</span></div>
      </section>
      <aside className="editor-inspector">
        <div className="panel-heading"><div><span className="editor-kicker">PROPERTIES</span><h2>{selected ? library.find(x => x.type === selected.type)?.label ?? selected.type : "Inspector"}</h2></div><span className="inspector-symbol"><LayoutGrid size={16}/></span></div>
        {!selected ? <div className="inspector-fields page-settings-fields">
          <div className="inspector-empty page-inspector-intro"><Smartphone size={20}/><b>Screen settings</b><span>Configure the selected page's surface and content behavior.</span></div>
          <label className="property-label">Screen background</label>
          <div className="color-control"><input type="color" value={page?.settings?.backgroundColor ?? "#ffffff"} onChange={e => updatePageSetting("backgroundColor", e.target.value)}/><code>{page?.settings?.backgroundColor ?? "#ffffff"}</code></div>
          <label className="property-label">Content padding <b>{page?.settings?.contentPadding ?? 14} px</b></label>
          <input className="property-range" type="range" min="0" max="48" value={page?.settings?.contentPadding ?? 14} onChange={e => updatePageSetting("contentPadding", Number(e.target.value))}/>
          <label className="property-label">Vertical scrolling</label>
          <div className="alignment-options"><button className={page?.settings?.scrollable !== false ? "chosen" : ""} onClick={() => updatePageSetting("scrollable", true)}>Enabled</button><button className={page?.settings?.scrollable === false ? "chosen" : ""} onClick={() => updatePageSetting("scrollable", false)}>Disabled</button></div>
        </div> : <div className="inspector-fields">
          <label className="property-label">Content</label>
          {selected.type !== "spacer" && <input className="property-input" value={String(selected.props.text ?? "")} onChange={e => updateProp("text", e.target.value)} placeholder="Element text"/>}
          <div className="property-divider"/>
          {selected.type === "input" && <>
            <label className="property-label">Placeholder</label>
            <input className="property-input" value={String(selected.props.placeholder ?? "")} onChange={e => updateProp("placeholder", e.target.value)}/>
            <label className="property-label">Input type</label>
            <select className="property-input" value={String(selected.props.inputType ?? "text")} onChange={e => updateProp("inputType", e.target.value)}>{["text","email","number","password","tel","url"].map(value => <option key={value} value={value}>{value}</option>)}</select>
            <label className="property-label">Change event key</label>
            <input className="property-input" value={String(selected.props.onChangeEvent ?? "component.change")} onChange={e => updateProp("onChangeEvent", e.target.value.trim())}/>
            <small className="asset-hint">Fires as the user edits this field. Read its content in Logic Studio with $event.value.</small>
          </>}
          {selected.type !== "input" && <>
            <label className="property-label">Logic event key</label>
            <input className="property-input" value={String(selected.props.onClickEvent ?? (selected.type === "button" ? "component.click" : "component.tap"))} onChange={e => updateProp("onClickEvent", e.target.value.trim())} placeholder={selected.type === "button" ? "component.click" : "component.tap"}/>
            <small className="asset-hint">Triggered when this element is tapped in Preview. Match this key with an Event node in Logic Studio.</small>
          </>}
          {selected.type !== "spacer" && <>
            <label className="property-label">Text color</label>
            <div className="color-control"><input type="color" value={String(selected.props.color ?? "#20283b")} onChange={e => updateProp("color", e.target.value)}/><code>{String(selected.props.color ?? "#20283b")}</code></div>
            {["button","card","column","row","image"].includes(selected.type) && <>
              <label className="property-label">Background</label>
              <div className="color-control"><input type="color" value={String(selected.props.background ?? "#f4f5fa")} onChange={e => updateProp("background", e.target.value)}/><code>{String(selected.props.background ?? "#f4f5fa")}</code></div>
            </>}
            {["text","button"].includes(selected.type) && <>
              <label className="property-label">Font size <b>{Number(selected.props.fontSize ?? 14)} px</b></label>
              <input className="property-range" type="range" min="10" max="36" value={Number(selected.props.fontSize ?? 14)} onChange={e => updateProp("fontSize", Number(e.target.value))}/>
              <label className="property-label">Font weight</label>
              <div className="alignment-options">{(["400","500","600","700","800"] as const).map(value => <button key={value} className={String(selected.props.weight ?? "500") === value ? "chosen" : ""} onClick={() => updateProp("weight", value)}>{value}</button>)}</div>
              {selected.type === "text" && <>
                <label className="property-label">Line height <b>{Number(selected.props.lineHeight ?? 1.3).toFixed(1)}</b></label>
                <input className="property-range" type="range" min="1" max="2" step="0.1" value={Number(selected.props.lineHeight ?? 1.3)} onChange={e => updateProp("lineHeight", Number(e.target.value))}/>
                <label className="property-label">Letter spacing <b>{Number(selected.props.letterSpacing ?? 0).toFixed(1)} px</b></label>
                <input className="property-range" type="range" min="-1" max="4" step="0.5" value={Number(selected.props.letterSpacing ?? 0)} onChange={e => updateProp("letterSpacing", Number(e.target.value))}/>
                <label className="property-label">Text style</label>
                <div className="alignment-options"><button className={selected.props.italic === true ? "chosen" : ""} onClick={() => updateProp("italic", selected.props.italic !== true)}>Italic</button><button className={selected.props.decoration === "underline" ? "chosen" : ""} onClick={() => updateProp("decoration", selected.props.decoration === "underline" ? "none" : "underline")}>Underline</button><button className={selected.props.decoration === "line-through" ? "chosen" : ""} onClick={() => updateProp("decoration", selected.props.decoration === "line-through" ? "none" : "line-through")}>Strike</button></div>
              </>}
            </>}
            {selected.type === "image" && <>
              <div className="property-divider"/>
              <label className="property-label">Image asset</label>
              <input ref={imageInputRef} className="asset-file-input" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" onChange={e => void uploadImage(e.target.files?.[0])}/>
              <button className="asset-action-button" type="button" onClick={() => imageInputRef.current?.click()} disabled={assetBusy}>{assetBusy ? "Adding image…" : selected.props.assetId ? "Replace image" : "Choose image"}</button>
              {selected.props.assetId && <button className="asset-clear-button" type="button" onClick={clearImage}>Remove image from element</button>}
              <span className="asset-hint">Stored on this device · Maximum 15 MB per image</span>
              <label className="property-label">Image fitting</label>
              <div className="alignment-options">{(["cover","contain","fill"] as const).map(value => <button key={value} className={(selected.props.imageFit ?? "cover") === value ? "chosen" : ""} onClick={() => updateProp("imageFit", value)}>{value[0].toUpperCase()+value.slice(1)}</button>)}</div>
              {project.resources.some(resource => resource.kind === "image") && <>
                <label className="property-label">Saved images</label>
                <div className="asset-library-grid">{project.resources.filter(resource => resource.kind === "image").map(resource => {
                  const usage = countAssetUsage(resource.id);
                  return <div key={resource.id} className={selected.props.assetId === resource.id ? "asset-library-item active" : "asset-library-item"}>
                    <button type="button" className="asset-library-select" onClick={() => assetUrls[resource.id] ? updateProp("assetId", resource.id) : setNotice("This image file is missing from local storage. Re-import the project or add the image again.")} title={resource.name}>
                      {assetUrls[resource.id] ? <img src={assetUrls[resource.id]} alt=""/> : <span className="asset-missing">Missing file</span>}
                      <span>{resource.name}</span>
                      <small>{assetSizes[resource.id] ? (assetSizes[resource.id] / 1024 / 1024).toFixed(2) + " MB" : "Unavailable"} · {usage} used</small>
                    </button>
                    <div className="asset-library-actions"><button type="button" onClick={() => renameAsset(resource.id, resource.name)}>Rename</button><button type="button" onClick={() => void deleteAsset(resource.id, resource.name)} disabled={usage > 0} title={usage > 0 ? "Remove this image from elements first" : "Delete image"}>Delete</button></div>
                  </div>;
                })}</div>
              </>}
            </>}
            <label className="property-label">Border width <b>{Number(selected.props.borderWidth ?? 0)} px</b></label>
            <input className="property-range" type="range" min="0" max="8" value={Number(selected.props.borderWidth ?? 0)} onChange={e => updateProp("borderWidth", Number(e.target.value))}/>
            <label className="property-label">Border color</label>
            <div className="color-control"><input type="color" value={String(selected.props.borderColor ?? "#d8ddea")} onChange={e => updateProp("borderColor", e.target.value)}/><code>{String(selected.props.borderColor ?? "#d8ddea")}</code></div>
            <label className="property-label">Opacity <b>{Math.round(Number(selected.props.opacity ?? 1) * 100)}%</b></label>
            <input className="property-range" type="range" min="20" max="100" step="5" value={Math.round(Number(selected.props.opacity ?? 1) * 100)} onChange={e => updateProp("opacity", Number(e.target.value) / 100)}/>
            <label className="property-label">Shadow</label>
            <div className="alignment-options">{(["none","soft","medium","strong"] as const).map(value => <button key={value} className={(selected.props.shadow ?? "none") === value ? "chosen" : ""} onClick={() => updateProp("shadow", value)}>{value === "none" ? "Off" : value[0].toUpperCase()+value.slice(1)}</button>)}</div>
            <label className="property-label">Accessibility label</label>
            <input className="property-input" value={String(selected.props.accessibilityLabel ?? "")} onChange={e => updateProp("accessibilityLabel", e.target.value)} placeholder="Describe this element"/>
          </>}
          {selected.type !== "spacer" && <>
            <label className="property-label">Padding <b>{Number(selected.props.padding ?? 0)} px</b></label>
            <input className="property-range" type="range" min="0" max="32" value={Number(selected.props.padding ?? 0)} onChange={e => updateProp("padding", Number(e.target.value))}/>
            <label className="property-label">Corner radius <b>{Number(selected.props.radius ?? 0)} px</b></label>
            <input className="property-range" type="range" min="0" max="28" value={Number(selected.props.radius ?? 0)} onChange={e => updateProp("radius", Number(e.target.value))}/>
          </>}
          {selected.type !== "spacer" && <>
            <label className="property-label">Width behavior</label>
            <div className="alignment-options width-mode-options">{(["fill","percent","fit"] as const).map(value => <button key={value} className={(selected.props.widthMode ?? "fill") === value ? "chosen" : ""} onClick={() => updateProp("widthMode", value)}>{value === "fill" ? "Fill" : value === "percent" ? "Percent" : "Fit"}</button>)}</div>
            {(selected.props.widthMode ?? "fill") === "percent" && <>
              <label className="property-label">Width <b>{Number(selected.props.width ?? 100)}%</b></label>
              <input className="property-range" type="range" min="10" max="100" step="5" value={Number(selected.props.width ?? 100)} onChange={e => updateProp("width", Number(e.target.value))}/>
            </>}
          </>}
          {(selected.type === "image" || selected.type === "spacer" || isContainer(selected)) && <>
            <label className="property-label">Height <b>{Number(selected.props.height ?? 24)} px</b></label>
            <input className="property-range" type="range" min="8" max="320" value={Number(selected.props.height ?? 24)} onChange={e => updateProp("height", Number(e.target.value))}/>
          </>}
          {selected.type === "text" && <>
            <label className="property-label">Alignment</label>
            <div className="alignment-options">{(["start","center","end"] as const).map(value => <button key={value} className={selected.props.align === value ? "chosen" : ""} onClick={() => updateProp("align", value)}>{value === "start" ? "Left" : value === "center" ? "Center" : "Right"}</button>)}</div>
          </>}
          {isContainer(selected) && <>
            <label className="property-label">Child spacing <b>{Number(selected.props.gap ?? 8)} px</b></label>
            <input className="property-range" type="range" min="0" max="32" value={Number(selected.props.gap ?? 8)} onChange={e => updateProp("gap", Number(e.target.value))}/>
            <label className="property-label">Child alignment</label>
            <div className="alignment-options">{(["start","center","end"] as const).map(value => <button key={value} className={selected.props.childAlign === value ? "chosen" : ""} onClick={() => updateProp("childAlign", value)}>{value === "start" ? "Stretch" : value === "center" ? "Center" : "End"}</button>)}</div>
            <label className="property-label">Content distribution</label>
            <div className="alignment-options">{(["start","center","end","between"] as const).map(value => <button key={value} className={selected.props.justify === value ? "chosen" : ""} onClick={() => updateProp("justify", value)}>{value === "start" ? "Start" : value === "center" ? "Center" : value === "end" ? "End" : "Between"}</button>)}</div>
            <div className="property-divider"/>
            <label className="property-label">Add inside this container</label>
            <div className="nested-add-grid">{(["text","button","card","column","row","image","spacer"] as ComponentKind[]).map(type => <button key={type} onClick={() => add(type, selected.id)}>{type}</button>)}</div>
            <label className="property-label">Nested elements: {selected.children?.length ?? 0}</label>
          </>}
          <div className="property-divider"/>
          <div className="element-actions"><button onClick={() => move(-1)} disabled={!selectedPosition || selectedPosition.index === 0} aria-label="Move up" title="Move up"><ArrowUp size={15}/></button><button onClick={() => move(1)} disabled={!selectedPosition || selectedPosition.index === selectedPosition.count - 1} aria-label="Move down" title="Move down"><ArrowDown size={15}/></button><button onClick={duplicateSelected} aria-label="Duplicate element" title="Duplicate"><Copy size={14}/> Duplicate</button><button className="delete-element" onClick={() => { updateComponents(current => deleteNested(current, selected.id)); setSelectedId(null); }}><Trash2 size={14}/> Remove</button></div>
        </div>}
      </aside>
    </div>
    {notice && <div className="editor-toast" role="status" aria-live="polite"><Info size={15}/><span>{notice}</span><button type="button" aria-label="Dismiss notification" onClick={() => setNotice("")}>×</button></div>}
  </main>;
}
