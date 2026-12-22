import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Check, CircleDot, GitBranch, MousePointer2, Plus, Trash2, Workflow, X } from "lucide-react";
import { runLogicGraph, createLogicExecutionSession, stepLogicExecutionSession, continueLogicExecutionSession, resetLogicExecutionSession, type LogicExecutionSession, type LogicRuntimeResult, type NovaLogicEdge, type NovaLogicGraph, type NovaLogicNode, type NovaProject, type NovaComponent } from "@nova/project-core";
import { projectRepository } from "./lib/projectRepository";

type Props = { project: NovaProject; theme: "light" | "dark"; onToggleTheme: () => void; onBack: () => void };
type Kind = NovaLogicNode["kind"];
const uid = () => globalThis.crypto?.randomUUID?.() ?? `logic-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const palette: { kind: Kind; label: string; type: string; tint: string }[] = [
  { kind: "event", label: "Event", type: "event.screen_open", tint: "violet" },
  { kind: "action", label: "Action", type: "action.show_message", tint: "blue" },
  { kind: "action", label: "Update UI", type: "action.set_component_property", tint: "blue" },
  { kind: "action", label: "Navigate", type: "action.navigate", tint: "blue" },
  { kind: "action", label: "Call function", type: "action.function_call", tint: "pink" },
  { kind: "action", label: "Return value", type: "action.function_return", tint: "pink" },
  { kind: "condition", label: "Condition", type: "condition.compare", tint: "amber" },
  { kind: "variable", label: "Variable", type: "variable.value", tint: "green" },
  { kind: "function", label: "Function", type: "function.custom", tint: "pink" }
];
function listPageComponents(items: NovaComponent[]): { id: string; type: string; label: string }[] {
  return items.flatMap(item => [{ id: item.id, type: item.type, label: typeof item.props.text === "string" && item.props.text.trim() ? item.props.text.trim() : item.type }, ...listPageComponents(item.children ?? [])]);
}
const newGraph = (pageId: string): NovaLogicGraph => ({ id: uid(), name: "Main flow", scope: "page", pageId, nodes: [], edges: [] });
export default function LogicStudio({ project: initialProject, theme, onToggleTheme, onBack }: Props) {
  const [project, setProject] = useState(initialProject);
  useEffect(() => { let active = true; void projectRepository.get(initialProject.id).then(latest => { if (active && latest) setProject(latest); }).catch(error => { if (active) setNotice(error instanceof Error ? error.message : "Could not load the latest project."); }); return () => { active = false; }; }, [initialProject.id]);
  const [activePageId, setActivePageId] = useState(initialProject.pages[0]?.id ?? "");
  const [activeFunctionId, setActiveFunctionId] = useState<string | null>(null);
  const [functionNameDraft, setFunctionNameDraft] = useState("");
  const [functionParamsDraft, setFunctionParamsDraft] = useState("");
  const [functionSchemaDraft, setFunctionSchemaDraft] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [connectMode, setConnectMode] = useState(false);
  const [connectFrom, setConnectFrom] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(true);
  const [zoom, setZoom] = useState(100);
  const [sourcePort, setSourcePort] = useState("next");
  const [eventName, setEventName] = useState("event.screen_open");
  const [eventPayload, setEventPayload] = useState("{}");
  const [runtimeResult, setRuntimeResult] = useState<LogicRuntimeResult | null>(null);
  const [selectedDebugStep, setSelectedDebugStep] = useState<number | null>(null);
  const [debugSession, setDebugSession] = useState<LogicExecutionSession | null>(null);
  const revisionRef = useRef(0);
  const dragRef = useRef<{ id: string; x: number; y: number; originX: number; originY: number } | null>(null);
  const activeFunction = project.functions?.find(item => item.id === activeFunctionId) ?? null;
  useEffect(() => { if (activeFunction) { setFunctionNameDraft(activeFunction.name); setFunctionParamsDraft(activeFunction.parameters.join(", ")); setFunctionSchemaDraft(JSON.stringify(activeFunction.parameterSchema ?? activeFunction.parameters.map(name => ({ name, type: "string", required: true })), null, 2)); } }, [activeFunction?.id]);
  const graph = useMemo(() => activeFunction?.graph ?? project.logicGraphs?.find(item => item.scope === "page" && item.pageId === activePageId) ?? null, [project.logicGraphs, project.functions, activePageId, activeFunction]);
  const nodes = graph?.nodes ?? [];
  const edges = graph?.edges ?? [];
  const selected = nodes.find(node => node.id === selectedId) ?? null;
  const validation = useMemo(() => {
    const issues: string[] = [];
    if (!graph) return issues;
    if (nodes.length > 500) issues.push("Graph exceeds 500 nodes.");
    if (edges.length > 1000) issues.push("Graph exceeds 1000 connections.");
    const ids = new Set(nodes.map(node => node.id));
    if (ids.size !== nodes.length) issues.push("Duplicate node IDs detected.");
    const edgeIds = new Set(edges.map(edge => edge.id));
    if (edgeIds.size !== edges.length) issues.push("Duplicate connection IDs detected.");
    edges.forEach(edge => { if (!ids.has(edge.sourceNodeId) || !ids.has(edge.targetNodeId)) issues.push("A connection points to a missing node."); });
    return issues;
  }, [graph, nodes, edges]);
  function updateGraph(change: (current: NovaLogicGraph) => NovaLogicGraph) {
    setProject(current => {
      if (activeFunctionId) {
        const functions = [...(current.functions ?? [])];
        const index = functions.findIndex(item => item.id === activeFunctionId);
        if (index < 0) return current;
        functions[index] = { ...functions[index], graph: change(functions[index].graph) };
        return { ...current, functions, updatedAt: new Date().toISOString() };
      }
      const currentGraph = current.logicGraphs?.find(item => item.scope === "page" && item.pageId === activePageId) ?? newGraph(activePageId);
      const nextGraph = change(currentGraph);
      const logicGraphs = current.logicGraphs ? [...current.logicGraphs] : [];
      const index = logicGraphs.findIndex(item => item.id === currentGraph.id);
      if (index >= 0) logicGraphs[index] = nextGraph; else logicGraphs.push(nextGraph);
      return { ...current, logicGraphs, updatedAt: new Date().toISOString() };
    });
    revisionRef.current += 1;
    setSaved(false);
  }
  function addNode(item: typeof palette[number]) {
    const node: NovaLogicNode = { id: uid(), kind: item.kind, type: item.type, label: item.label === "Event" ? "Screen opened" : item.type === "action.show_message" ? "Show message" : item.type === "action.set_component_property" ? "Update component" : item.type === "action.navigate" ? "Navigate to page" : item.type === "action.function_call" ? "Call function" : item.label, position: { x: 90 + (nodes.length % 3) * 280, y: 90 + Math.floor(nodes.length / 3) * 180 }, config: {} };
    updateGraph(current => ({ ...current, nodes: [...current.nodes, node] }));
    setSelectedId(node.id);
    setNotice(`${item.label} node added.`);
  }
  function tapNode(id: string) {
    if (!connectMode) { setSelectedId(id); setSelectedEdgeId(null); return; }
    if (!connectFrom) { setConnectFrom(id); setSelectedId(id); setSelectedEdgeId(null); setNotice("Now tap the destination node."); return; }
    if (connectFrom === id) { setNotice("Choose a different destination."); return; }
    if (edges.some(edge => edge.sourceNodeId === connectFrom && edge.targetNodeId === id)) { setNotice("These nodes are already connected."); return; }
    const edge: NovaLogicEdge = { id: uid(), sourceNodeId: connectFrom, targetNodeId: id, sourcePort, targetPort: "input" };
    updateGraph(current => ({ ...current, edges: [...current.edges, edge] }));
    setConnectFrom(null); setConnectMode(false); setSelectedId(null); setSelectedEdgeId(edge.id); setNotice("Connection created.");
  }
  function removeNode(id: string) {
    updateGraph(current => ({ ...current, nodes: current.nodes.filter(node => node.id !== id), edges: current.edges.filter(edge => edge.sourceNodeId !== id && edge.targetNodeId !== id) }));
    setSelectedId(null);
    setSelectedEdgeId(null);
    if (connectFrom === id) { setConnectFrom(null); setConnectMode(false); }
  }
  function removeEdge(id: string) {
    updateGraph(current => ({ ...current, edges: current.edges.filter(edge => edge.id !== id) }));
    setSelectedEdgeId(null);
    setNotice("Connection deleted.");
  }
  function updateSelectedConfig(key: string, value: unknown) {
    if (!selected) return;
    updateGraph(current => ({ ...current, nodes: current.nodes.map(node => node.id === selected.id ? { ...node, config: { ...node.config, [key]: value } } : node) }));
  }
  function runPreview() {
    setSelectedDebugStep(null);
    if (!graph) { setRuntimeResult({ status: "stopped", steps: 0, variables: {}, effects: [], trace: [], debugSteps: [], warnings: ["Add nodes and connect a flow before running preview."] }); return; }
    let payload: Record<string, string | number | boolean | null>;
    try {
      const parsed: unknown = JSON.parse(eventPayload);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Payload must be a JSON object.");
      if (Object.values(parsed).some(value => value !== null && !["string", "number", "boolean"].includes(typeof value))) throw new Error("Payload values must be text, numbers, booleans, or null.");
      payload = parsed as Record<string, string | number | boolean | null>;
    } catch (error) {
      setRuntimeResult({ status: "stopped", steps: 0, variables: {}, effects: [], trace: [], debugSteps: [], warnings: [error instanceof Error ? error.message : "Invalid event payload."] });
      return;
    }
    const result = runLogicGraph(graph, { eventName: activeFunction ? "function.invoke" : eventName.trim(), payload, variables: activeFunction ? {} : project.variables ?? {}, routeParams: activeFunction ? {} : project.routeParams ?? {}, functions: project.functions ?? [] });
    setRuntimeResult(result);
    if (JSON.stringify(project.variables ?? {}) !== JSON.stringify(result.variables)) {
      setProject(current => ({ ...current, variables: result.variables, updatedAt: new Date().toISOString() }));
      revisionRef.current += 1;
      setSaved(false);
    }
  }
  function startStepDebugger() {
    if (!graph) return;
    let payload: Record<string, string | number | boolean | null>;
    try {
      const parsed: unknown = JSON.parse(eventPayload);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || Object.values(parsed).some(value => value !== null && !["string", "number", "boolean"].includes(typeof value))) throw new Error("Payload must be a JSON object containing primitive values.");
      payload = parsed as Record<string, string | number | boolean | null>;
    } catch (error) { setNotice(error instanceof Error ? error.message : "Invalid event payload."); return; }
    const breakpoints = [...graph.nodes.filter(node => node.config.breakpoint === true).map(node => node.id), ...(project.functions ?? []).flatMap(fn => fn.graph.nodes.filter(node => node.config.breakpoint === true).map(node => `${fn.id}:${node.id}`))];
    const session = createLogicExecutionSession(graph, { eventName: activeFunction ? "function.invoke" : eventName.trim(), payload, variables: activeFunction ? {} : project.variables ?? {}, routeParams: activeFunction ? {} : project.routeParams ?? {}, functions: project.functions ?? [] }, breakpoints);
    setDebugSession(session); setRuntimeResult(session.result); setSelectedDebugStep(session.result.debugSteps.length ? session.result.debugSteps.length - 1 : null);
    if (session.paused) setNotice("Breakpoint reached: " + session.hitBreakpointId);
  }
  function stepDebugger() {
    if (!debugSession) return;
    const next = stepLogicExecutionSession(debugSession);
    setDebugSession(next); setRuntimeResult(next.result);
    setSelectedDebugStep(next.result.debugSteps.length ? next.result.debugSteps.length - 1 : null);
    if (next.paused) setNotice("Breakpoint reached: " + next.hitBreakpointId);
  }
  function continueDebugger() {
    if (!debugSession) return;
    const next = continueLogicExecutionSession(debugSession);
    setDebugSession(next); setRuntimeResult(next.result);
    setSelectedDebugStep(next.result.debugSteps.length ? next.result.debugSteps.length - 1 : null);
    if (next.paused) setNotice("Breakpoint reached: " + next.hitBreakpointId);
  }
  function resetDebugger() {
    if (!debugSession) return;
    const next = resetLogicExecutionSession(debugSession);
    setDebugSession(next); setRuntimeResult(next.result);
    setSelectedDebugStep(next.result.debugSteps.length ? next.result.debugSteps.length - 1 : null);
  }
  function moveNode(id: string, x: number, y: number) {
    updateGraph(current => ({ ...current, nodes: current.nodes.map(node => node.id === id ? { ...node, position: { x: Math.max(0, Math.min(3000, x)), y: Math.max(0, Math.min(2000, y)) } } : node) }));
  }
  useEffect(() => {
    if (saved) return;
    const timer = window.setTimeout(async () => {
      const revision = revisionRef.current;
      setSaving(true);
      try {
        await projectRepository.save({ ...project, updatedAt: new Date().toISOString() });
        if (revisionRef.current === revision) setSaved(true); else setSaved(false);
        setNotice("Logic graph saved on this device.");
      } catch (error) { setNotice(error instanceof Error ? error.message : "Could not save logic graph."); }
      finally { setSaving(false); }
    }, 700);
    return () => window.clearTimeout(timer);
  }, [project, saved]);
  useEffect(() => () => { if (dragRef.current) dragRef.current = null; }, []);
  const pageName = activeFunction ? `Function · ${activeFunction.name}` : project.pages.find(page => page.id === activePageId)?.name ?? "Page";
  return <main className="editor-shell logic-shell">
    <header className="editor-topbar">
      <button className="editor-back" onClick={onBack} aria-label="Back to design editor"><ArrowLeft size={18}/></button>
      <div className="editor-project-title"><span className="editor-brand">NOVA <b>STUDIO</b></span><i/><strong>{project.name}</strong></div>
      <div className="editor-actions"><button className="history-button theme-toggle" onClick={onToggleTheme} aria-label="Toggle theme">{theme === "dark" ? "☀" : "☾"}</button><span className={saved ? "save-state" : "save-state unsaved"} role="status">{saved ? <Check size={13}/> : null}{saving ? "Saving…" : saved ? "Saved" : "Unsaved"}</span></div>
    </header>
    <div className="editor-heading"><div><span className="editor-kicker">LOGIC STUDIO / GRAPH EDITOR</span><h1>Visual logic</h1><p>Arrange nodes and connect their flow. Tap Connect, then select a source and destination.</p></div><div className="device-chip"><Workflow size={15}/> {pageName} · Graph</div></div>
    <div className="logic-toolbar">
      <div className="logic-page-select"><label htmlFor="logic-page">Graph</label><select id="logic-page" value={activeFunctionId ?? `page:${activePageId}`} onChange={event => { const value = event.target.value; setActiveFunctionId(value.startsWith("function:") ? value.slice(9) : null); if (value.startsWith("page:")) setActivePageId(value.slice(5)); setSelectedId(null); setSelectedEdgeId(null); setConnectFrom(null); setConnectMode(false); }}><optgroup label="Pages">{project.pages.map(page => <option key={page.id} value={`page:${page.id}`}>{page.name}</option>)}</optgroup><optgroup label="Functions">{(project.functions ?? []).map(fn => <option key={fn.id} value={`function:${fn.id}`}>{fn.name}()</option>)}</optgroup></select></div>
      <button className={connectMode ? "logic-connect active" : "logic-connect"} onClick={() => { setConnectMode(value => !value); setConnectFrom(null); setNotice(connectMode ? "Connection mode closed." : "Tap a source node, then a destination."); }}><GitBranch size={15}/>{connectMode ? "Cancel connect" : "Connect nodes"}</button><label className="logic-port-select">Output <select value={sourcePort} onChange={event => setSourcePort(event.target.value)}><option value="next">Next</option><option value="true">True</option><option value="false">False</option></select></label><button className="logic-run-button" onClick={runPreview}><Workflow size={15}/> Run preview</button>
      <div className="logic-zoom"><button onClick={() => setZoom(value => Math.max(60, value - 10))}>−</button><span>{zoom}%</span><button onClick={() => setZoom(value => Math.min(140, value + 10))}>+</button></div>
    </div>
    <div className="logic-workspace">
      <aside className="logic-library">
        <span className="editor-kicker">NODE LIBRARY</span><h3>Add a node</h3>
        {palette.map(item => <button key={item.type} className={`logic-library-item ${item.tint}`} disabled={nodes.length >= 500} onClick={() => addNode(item)}><span className="logic-library-symbol">{item.label.slice(0,1)}</span><span><b>{item.label}</b><small>{item.type}</small></span><Plus size={15}/></button>)}
        <div className="logic-library-note">Nodes are stored in the project and remain editable after reopening.</div>
        <div className="logic-function-manager"><span className="editor-kicker">FUNCTION STUDIO</span><h3>Project functions</h3><button className="logic-run-button" onClick={() => { const id = uid(); const fnName = `Function ${ (project.functions?.length ?? 0) + 1}`; const eventNode: NovaLogicNode = { id: uid(), kind: "event", type: "function.invoke", label: "Function input", position: { x: 90, y: 120 }, config: {} }; const returnNode: NovaLogicNode = { id: uid(), kind: "action", type: "action.function_return", label: "Return value", position: { x: 430, y: 120 }, config: { value: "$event.value" } }; const fn = { id, name: fnName, parameters: ["value"], parameterSchema: [{ name: "value", type: "string" as const, required: true }], graph: { id: uid(), name: fnName, scope: "project" as const, nodes: [eventNode, returnNode], edges: [{ id: uid(), sourceNodeId: eventNode.id, targetNodeId: returnNode.id }] } }; setProject(current => ({ ...current, functions: [...(current.functions ?? []), fn], updatedAt: new Date().toISOString() })); setActiveFunctionId(id); setFunctionNameDraft(fnName); setFunctionParamsDraft("value"); setFunctionSchemaDraft(JSON.stringify([{ name: "value", type: "string", required: true }], null, 2)); setSelectedId(null); setSaved(false); revisionRef.current += 1; setNotice("Function created. Edit its input and return nodes on the canvas."); }}><Plus size={14}/> New function</button>{(project.functions ?? []).map(fn => <div className="logic-function-row" key={fn.id}><button onClick={() => { setActiveFunctionId(fn.id); setFunctionNameDraft(fn.name); setFunctionParamsDraft(fn.parameters.join(", ")); setFunctionSchemaDraft(JSON.stringify(fn.parameterSchema ?? fn.parameters.map(name => ({ name, type: "string", required: true })), null, 2)); setSelectedId(null); setSelectedEdgeId(null); }}>{fn.name} <small>{fn.parameters.length} inputs</small></button><button aria-label={`Delete ${fn.name}`} onClick={() => { setProject(current => ({ ...current, functions: (current.functions ?? []).filter(item => item.id !== fn.id), updatedAt: new Date().toISOString() })); if (activeFunctionId === fn.id) setActiveFunctionId(null); setSaved(false); revisionRef.current += 1; }}><Trash2 size={13}/></button></div>)}</div>
      </aside>
      <section className="logic-canvas-wrap">
        <div className="logic-canvas-scroll">
          <div className="logic-canvas" style={{ width: 1200 * zoom / 100, height: 900 * zoom / 100 }}>
            <div className="logic-canvas-inner" style={{ width: 1200, height: 900, transform: `scale(${zoom / 100})`, transformOrigin: "top left" }}>
              <svg className="logic-edges" width="1200" height="900" aria-hidden="true">
                {edges.map(edge => {
                  const from = nodes.find(node => node.id === edge.sourceNodeId), to = nodes.find(node => node.id === edge.targetNodeId);
                  if (!from || !to) return null;
                  const x1 = from.position.x + 190, y1 = from.position.y + 70, x2 = to.position.x, y2 = to.position.y + 70, curve = Math.max(55, Math.abs(x2 - x1) / 2);
                  return <g key={edge.id}><path d={`M ${x1} ${y1} C ${x1 + curve} ${y1}, ${x2 - curve} ${y2}, ${x2} ${y2}`} fill="none" stroke={selectedEdgeId === edge.id ? "#d28b36" : "#7d8ee5"} strokeWidth={selectedEdgeId === edge.id ? 4 : 2.5} strokeLinecap="round" style={{ pointerEvents: "stroke", cursor: "pointer" }} onClick={() => { setSelectedId(null); setSelectedEdgeId(edge.id); }}/><circle cx={x2} cy={y2} r="4" fill="#7d8ee5"/></g>;
                })}
              </svg>
              {nodes.map(node => <article key={node.id} className={`logic-node ${node.kind} ${selectedId === node.id ? "selected" : ""} ${connectFrom === node.id ? "connect-source" : ""} ${node.config.breakpoint === true ? "has-breakpoint" : ""} ${debugSession?.paused && debugSession.hitBreakpointId === node.id ? "breakpoint-paused" : ""}`} style={{ left: node.position.x, top: node.position.y }} onClick={() => tapNode(node.id)} onPointerDown={event => { if (connectMode) return; event.stopPropagation(); const rect = event.currentTarget.parentElement?.getBoundingClientRect(); if (!rect) return; dragRef.current = { id: node.id, x: event.clientX, y: event.clientY, originX: node.position.x, originY: node.position.y }; event.currentTarget.setPointerCapture(event.pointerId); }} onPointerMove={event => { const drag = dragRef.current; if (!drag || drag.id !== node.id || connectMode) return; const dx = (event.clientX - drag.x) / (zoom / 100), dy = (event.clientY - drag.y) / (zoom / 100); moveNode(node.id, drag.originX + dx, drag.originY + dy); drag.x = event.clientX; drag.y = event.clientY; drag.originX = node.position.x + dx; drag.originY = node.position.y + dy; }} onPointerUp={() => { dragRef.current = null; }}>
                <div className="logic-node-head"><span className="logic-node-kind">{node.kind}</span>{node.config.breakpoint === true && <span className="logic-breakpoint-mark">BP</span>}<span className="logic-node-port in"/><span className="logic-node-port out"/></div><b>{node.label}</b><small>{node.type}</small><div className="logic-node-foot"><span>INPUT</span><span>OUTPUT</span></div>
              </article>)}
              {!nodes.length && <div className="logic-empty"><Workflow size={28}/><b>Your logic canvas is empty</b><span>Add an Event node to begin building a flow.</span></div>}
            </div>
          </div>
        </div>
        <div className="logic-canvas-status"><span><i/> {nodes.length} nodes</span><span>{edges.length} connections</span><span>{connectMode ? connectFrom ? "Choose destination…" : "Choose source…" : "Drag nodes to arrange"}</span></div>
      </section>
      <aside className="logic-inspector">
        <span className="editor-kicker">INSPECTOR</span><h3>{selected ? "Node properties" : "Graph overview"}</h3>
        {selectedEdgeId ? <><p className="logic-inspector-copy">Selected connection</p><div className="logic-kind-chip">Flow connection</div><button className="logic-delete" onClick={() => removeEdge(selectedEdgeId)}><Trash2 size={14}/> Delete connection</button></> : selected ? <><label>Node label</label><input value={selected.label} maxLength={120} onChange={event => updateGraph(current => ({ ...current, nodes: current.nodes.map(node => node.id === selected.id ? { ...node, label: event.target.value } : node) }))}/><label>Node type</label><input value={selected.type} onChange={event => updateGraph(current => ({ ...current, nodes: current.nodes.map(node => node.id === selected.id ? { ...node, type: event.target.value } : node) }))}/><label>Node category</label><div className="logic-kind-chip">{selected.kind}</div><label className="logic-breakpoint-toggle"><input type="checkbox" checked={selected.config.breakpoint === true} onChange={event => updateSelectedConfig("breakpoint", event.target.checked)}/> Breakpoint on this node</label>{selected.kind === "event" && <><label>Event name</label><input value={String(selected.config.eventName ?? selected.type)} onChange={event => updateSelectedConfig("eventName", event.target.value)}/></>}{selected.kind === "action" && selected.type === "action.function_call" && <><label>Function</label><select value={String(selected.config.functionId ?? "")} onChange={event => updateSelectedConfig("functionId", event.target.value)}><option value="">Choose function…</option>{(project.functions ?? []).map(fn => <option key={fn.id} value={fn.id}>{fn.name}({fn.parameters.join(", ")})</option>)}</select><label>Arguments (JSON)</label><textarea rows={4} value={String(selected.config.args ?? "{}")} onChange={event => updateSelectedConfig("args", event.target.value)} placeholder={'{"value":"$event.amount"}'}/><label>Result variable (optional)</label><input value={String(selected.config.resultVariable ?? "")} onChange={event => updateSelectedConfig("resultVariable", event.target.value)} placeholder="calculatedValue"/><small className="asset-hint">Map every declared parameter to a primitive value or $event.key / $var.key.</small></>}{selected.kind === "action" && selected.type === "action.function_return" && <><label>Returned value</label><input value={String(selected.config.value ?? "")} placeholder="$event.value or $var.total" onChange={event => updateSelectedConfig("value", event.target.value)}/><small className="asset-hint">A function can have multiple return nodes on different condition branches. The first reached return ends that function call.</small></>}{selected.type === "action.show_message" && <><label>Message</label><input value={String(selected.config.message ?? "")} placeholder="Hello world or $var.name" onChange={event => updateSelectedConfig("message", event.target.value)}/></>}{selected.kind === "action" && selected.type === "action.set_component_property" && <><label>Target component</label><select value={String(selected.config.componentId ?? "")} onChange={event => updateSelectedConfig("componentId", event.target.value)}><option value="">Choose a component…</option>{listPageComponents(project.pages.find(page => page.id === activePageId)?.components ?? []).map(component => <option key={component.id} value={component.id}>{component.label} · {component.type}</option>)}</select><label>Property to update</label><select value={String(selected.config.property ?? "text")} onChange={event => updateSelectedConfig("property", event.target.value)}>{["text","value","placeholder","color","background","opacity","fontSize"].map(property => <option key={property} value={property}>{property}</option>)}</select><label>New value</label><input value={String(selected.config.value ?? "")} placeholder="$event.value or $var.name" onChange={event => updateSelectedConfig("value", event.target.value)}/><small className="asset-hint">Targets an element on the current page. Dynamic values can come from the triggering event or a variable.</small></>}{selected.kind === "action" && selected.type === "action.navigate" && <><label>Destination page</label><select value={String(selected.config.pageId ?? "")} onChange={event => updateSelectedConfig("pageId", event.target.value)}><option value="">Choose a page…</option>{project.pages.filter(page => page.id !== activePageId).map(page => <option key={page.id} value={page.id}>{page.name} · {page.route}</option>)}</select><label>Route parameters (JSON)</label><textarea rows={5} value={String(selected.config.params ?? "{}")} placeholder='{"userId":"$var.userId","source":"$event.componentId"}' onChange={event => updateSelectedConfig("params", event.target.value)}/><small className="asset-hint">Pass values to the destination page. They are available on the destination page as $route.userId, separate from shared project variables. Use $event.key or $var.name for dynamic values.</small></>}{selected.kind === "action" && selected.type === "action.set_variable" && <><label>Variable name</label><input value={String(selected.config.name ?? "")} onChange={event => updateSelectedConfig("name", event.target.value)}/><label>Value</label><input value={String(selected.config.value ?? "")} onChange={event => updateSelectedConfig("value", event.target.value)}/></>}{selected.kind === "variable" && <><label>Variable name</label><input value={String(selected.config.name ?? "")} onChange={event => updateSelectedConfig("name", event.target.value)}/><label>Value</label><input value={String(selected.config.value ?? "")} onChange={event => updateSelectedConfig("value", event.target.value)}/></>}{selected.kind === "condition" && <><label>Left value</label><input value={String(selected.config.left ?? "")} placeholder="$event.role or $var.name" onChange={event => updateSelectedConfig("left", event.target.value)}/><label>Operator</label><select value={String(selected.config.operator ?? "equals")} onChange={event => updateSelectedConfig("operator", event.target.value)}><option value="equals">Equals</option><option value="not_equals">Not equals</option><option value="greater_than">Greater than</option><option value="less_than">Less than</option><option value="contains">Contains</option><option value="truthy">Truthy</option></select><label>Right value</label><input value={String(selected.config.right ?? "")} onChange={event => updateSelectedConfig("right", event.target.value)}/></>}<label>Position</label><div className="logic-position">{Math.round(selected.position.x)} × {Math.round(selected.position.y)}</div><button className="logic-delete" onClick={() => removeNode(selected.id)}><Trash2 size={14}/> Delete node</button></> : <><p className="logic-inspector-copy">Select a node to edit its properties. Connect nodes to define the graph structure.</p><div className="logic-stat"><b>{nodes.length}</b><span>Nodes</span></div><div className="logic-stat"><b>{edges.length}</b><span>Connections</span></div></>}
        <div className={validation.length ? "logic-validation invalid" : "logic-validation"}><span>{validation.length ? <X size={14}/> : <Check size={14}/>} {validation.length ? "Graph needs attention" : "Graph structure valid"}</span>{validation.map((issue,index) => <small key={index}>{issue}</small>)}</div>
      </aside>
    </div>
    <section className="logic-preview-panel"><div className="logic-preview-head"><div><span className="editor-kicker">RUNTIME SANDBOX</span><h3>Execution preview</h3></div><span className={`logic-runtime-status ${runtimeResult?.status ?? "idle"}`}>{runtimeResult?.status ?? "Not run"}</span></div>{activeFunction && <div className="logic-function-editor"><label>Function name<input value={functionNameDraft || activeFunction.name} onChange={event => setFunctionNameDraft(event.target.value)} onBlur={() => { const name = functionNameDraft.trim(); if (name && name !== activeFunction.name) { setProject(current => ({ ...current, functions: (current.functions ?? []).map(fn => fn.id === activeFunction.id ? { ...fn, name } : fn), updatedAt: new Date().toISOString() })); setSaved(false); revisionRef.current += 1; } }}/></label><label>Return type<select value={activeFunction.returnType ?? "any"} onChange={event => { const returnType = event.target.value; setProject(current => ({ ...current, functions: (current.functions ?? []).map(fn => fn.id === activeFunction.id ? { ...fn, returnType: returnType === "any" ? undefined : returnType as "string" | "number" | "boolean" | "void" } : fn), updatedAt: new Date().toISOString() })); setSaved(false); revisionRef.current += 1; }}><option value="any">Any (legacy)</option><option value="string">String</option><option value="number">Number</option><option value="boolean">Boolean</option><option value="void">No return value</option></select></label><label>Parameters (comma-separated)<input value={functionParamsDraft || activeFunction.parameters.join(", ")} onChange={event => setFunctionParamsDraft(event.target.value)} onBlur={() => { const parameters = functionParamsDraft.split(",").map(value => value.trim()).filter(Boolean); if (parameters.length <= 32 && parameters.every(value => /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(value)) && new Set(parameters).size === parameters.length) { setProject(current => ({ ...current, functions: (current.functions ?? []).map(fn => fn.id === activeFunction.id ? { ...fn, parameters } : fn), updatedAt: new Date().toISOString() })); setSaved(false); revisionRef.current += 1; } else setNotice("Use unique parameter names: letters, numbers and underscores; max 32."); }}/></label><label className="logic-schema-editor">Parameter definitions (JSON)<textarea rows={7} spellCheck={false} value={functionSchemaDraft} onChange={event => setFunctionSchemaDraft(event.target.value)} onBlur={() => { try { const schema = JSON.parse(functionSchemaDraft); if (!Array.isArray(schema) || schema.length > 32 || schema.some(item => !item || typeof item.name !== "string" || !/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(item.name) || !["string","number","boolean"].includes(item.type) || (item.required !== undefined && typeof item.required !== "boolean") || (item.defaultValue !== undefined && typeof item.defaultValue !== item.type)) || new Set(schema.map(item => item.name)).size !== schema.length) throw new Error("Invalid parameter schema"); const parameters = schema.map(item => item.name); setProject(current => ({ ...current, functions: (current.functions ?? []).map(fn => fn.id === activeFunction.id ? { ...fn, parameters, parameterSchema: schema } : fn), updatedAt: new Date().toISOString() })); setFunctionParamsDraft(parameters.join(", ")); setSaved(false); revisionRef.current += 1; setNotice("Function parameter types and defaults saved."); } catch { setNotice("Invalid schema. Use name, type, required and optional defaultValue."); } }}/></label><p className="asset-hint">Supported types: string, number, boolean. Set required to false for optional inputs; defaultValue fills a missing argument. Values are available as $event.parameterName.</p><p className="asset-hint">Function input values are available as $event.parameterName. Edit the Return value node on this canvas to choose the returned value.</p></div>}
    <div className="logic-preview-inputs"><label>Event name<input value={eventName} onChange={event => setEventName(event.target.value)} placeholder="event.screen_open"/></label><label>Event payload (JSON)<textarea value={eventPayload} onChange={event => setEventPayload(event.target.value)} rows={2} spellCheck={false}/></label><button className="logic-run-button" onClick={runPreview}><Workflow size={15}/> Run graph</button><button className="logic-run-button" onClick={startStepDebugger}>Start debugger</button>{debugSession && <><button className="logic-run-button" onClick={stepDebugger} disabled={debugSession.paused || debugSession.result.status === "completed" || debugSession.result.status === "stopped" || debugSession.stepBudget >= debugSession.maxSteps}>Step</button><button className="logic-run-button" onClick={continueDebugger} disabled={debugSession.result.status === "completed" || debugSession.result.status === "stopped" || debugSession.stepBudget >= debugSession.maxSteps}>Continue</button><button className="logic-run-button" onClick={resetDebugger}>Reset</button><span className="asset-hint">{debugSession.paused ? "Paused at breakpoint" : debugSession.stepBudget === 0 ? "Ready · no nodes executed" : debugSession.result.status === "completed" ? "Execution completed" : debugSession.result.status === "limit_reached" ? "Execution limit reached · Reset to run again" : "Step-by-step session"}</span></>}</div>{runtimeResult && <div className="logic-preview-output"><div className="logic-runtime-metrics"><span><b>{runtimeResult.steps}</b> steps</span><span><b>{runtimeResult.effects.length}</b> effects</span><span><b>{runtimeResult.trace.length}</b> traced nodes</span></div>{runtimeResult.debugSteps.length > 0 && <section className="logic-debugger"><div className="logic-debugger-heading"><strong>Execution debugger</strong><span>{runtimeResult.debugSteps.length} snapshots</span></div><div className="logic-debugger-list">{runtimeResult.debugSteps.map((step,index)=><button type="button" className={`logic-debug-step ${selectedDebugStep === index ? "selected" : ""}`} key={`${step.nodeId}-${index}`} onClick={()=>setSelectedDebugStep(index)}><span className="logic-debug-step-number">{step.step}</span><span className="logic-debug-step-copy"><b>{step.nodeLabel}</b><small>{step.functionPath.length ? `Function: ${step.functionPath.map(id => project.functions?.find(fn => fn.id === id)?.name ?? id).join(" → ")}` : "Main graph"} · {step.nodeType} · {step.via}</small></span>{step.warningCount>0 && <em>{step.warningCount} warning</em>}</button>)}</div>{selectedDebugStep !== null && runtimeResult.debugSteps[selectedDebugStep] && <div className="logic-debug-inspector"><div><b>Step {runtimeResult.debugSteps[selectedDebugStep].step}: {runtimeResult.debugSteps[selectedDebugStep].nodeLabel}</b><small>Node ID: {runtimeResult.debugSteps[selectedDebugStep].nodeId}{runtimeResult.debugSteps[selectedDebugStep].functionPath.length ? ` · Function path: ${runtimeResult.debugSteps[selectedDebugStep].functionPath.map(id => project.functions?.find(fn => fn.id === id)?.name ?? id).join(" → ")}` : " · Main graph"}</small></div><strong>Variables after this step</strong><pre>{JSON.stringify(runtimeResult.debugSteps[selectedDebugStep].variables,null,2)}</pre></div>}</section>}{runtimeResult.returnValue !== undefined && <div className="logic-effect"><b>Function return value</b><span>{String(runtimeResult.returnValue)}</span></div>}{runtimeResult.effects.map((effect,index)=><div className="logic-effect" key={`${effect.nodeId}-${index}`}><b>{effect.type === "show_message" ? "Show message" : effect.type === "set_component_property" ? "Update component" : "Navigate"}</b><span>{effect.type === "show_message" ? (effect.message || "(empty message)") : effect.type === "set_component_property" ? `${effect.componentId} · ${effect.property} = ${String(effect.value ?? "null")}` : `${project.pages.find(page => page.id === effect.pageId)?.name ?? effect.pageId} · ${JSON.stringify(effect.params)}`}</span></div>)}{Object.keys(runtimeResult.variables).length>0 && <><strong className="logic-runtime-vars-title">{activeFunction ? "Function-local variables" : "Shared project variables"}</strong><pre>{JSON.stringify(runtimeResult.variables,null,2)}</pre></>}{runtimeResult.trace.length>0 && <p className="logic-trace">Trace: {runtimeResult.trace.join(" → ")}</p>}{runtimeResult.warnings.map((warning,index)=><p className="logic-warning" key={index}>{warning}</p>)}</div>}<p className="logic-preview-foot">Sandbox only: messages are displayed here; component updates are applied in the Design preview. No Android device or network actions are triggered.</p></section>
    {notice && <div className="editor-toast" role="status" aria-live="polite"><CircleDot size={15}/><span>{notice}</span><button onClick={() => setNotice("")} aria-label="Dismiss notification">×</button></div>}
  </main>;
}
