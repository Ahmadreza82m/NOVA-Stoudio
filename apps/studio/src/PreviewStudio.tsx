import { useEffect, useMemo, useRef, useState } from "react";
import type { NovaComponent, NovaProject } from "@nova/project-core";
import { AlertTriangle, ArrowLeft, Columns2, Info, Monitor, Moon, RotateCcw, Smartphone, Sun, Tablet } from "lucide-react";
import { assetRepository } from "./lib/projectRepository";
import { MAX_TRANSITIONS, runPreviewEvent } from "./lib/previewRuntime";
import { PreviewComponent } from "./VisualEditor";

type Props = { project: NovaProject; theme: "light" | "dark"; onToggleTheme: () => void; onBack: () => void };

type DeviceKey = "phone" | "tablet" | "foldable" | "desktop";

const DEVICES: Record<DeviceKey, { label: string; icon: typeof Smartphone; portrait: { width: number; height: number } }> = {
  phone: { label: "Phone", icon: Smartphone, portrait: { width: 390, height: 844 } },
  tablet: { label: "Tablet", icon: Tablet, portrait: { width: 820, height: 1180 } },
  foldable: { label: "Foldable", icon: Columns2, portrait: { width: 673, height: 841 } },
  desktop: { label: "Desktop", icon: Monitor, portrait: { width: 1280, height: 800 } }
};

type LogEntry = { id: number; kind: "event" | "message" | "warning"; text: string };

/** Interactive runtime preview: real logic graphs, real navigation, real input events. */
export default function PreviewStudio({ project: initialProject, theme, onToggleTheme, onBack }: Props) {
  const [preview, setPreview] = useState<NovaProject>(() => structuredClone(initialProject));
  const previewRef = useRef(preview);
  const [activePageId, setActivePageId] = useState(initialProject.pages[0]?.id ?? "");
  const [device, setDevice] = useState<DeviceKey>("phone");
  const [landscape, setLandscape] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [toast, setToast] = useState("");
  const [assetUrls, setAssetUrls] = useState<Record<string, string>>({});
  const logIdRef = useRef(0);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    previewRef.current = preview;
  }, [preview]);

  // Image assets are read-only in preview: load their blobs once per project.
  useEffect(() => {
    let active = true;
    const urls: Record<string, string> = {};
    const load = async () => {
      for (const resource of initialProject.resources.filter(item => item.kind === "image")) {
        const blob = await assetRepository.get(resource.id).catch(() => null);
        if (!active) break;
        if (blob) urls[resource.id] = URL.createObjectURL(blob);
      }
      if (active) setAssetUrls(urls); else Object.values(urls).forEach(URL.revokeObjectURL);
    };
    void load();
    return () => { active = false; Object.values(urls).forEach(URL.revokeObjectURL); };
  }, [initialProject.id, initialProject.resources]);

  useEffect(() => () => { if (toastTimerRef.current) clearTimeout(toastTimerRef.current); }, []);

  const activePage = preview.pages.find(page => page.id === activePageId) ?? preview.pages[0];
  const deviceSize = DEVICES[device].portrait;
  const frameWidth = landscape ? deviceSize.height : deviceSize.width;
  const frameHeight = landscape ? deviceSize.width : deviceSize.height;

  const pageBackground = activePage?.settings?.backgroundColor ?? "#f4f6fb";
  const pagePadding = typeof activePage?.settings?.contentPadding === "number" ? activePage.settings.contentPadding : 16;
  const scrollable = activePage?.settings?.scrollable !== false;

  function pushLog(kind: LogEntry["kind"], text: string) {
    logIdRef.current += 1;
    const entry: LogEntry = { id: logIdRef.current, kind, text };
    setLog(current => [entry, ...current].slice(0, 40));
  }

  function showToast(message: string) {
    setToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(""), 3200);
  }

  function pageId() {
    return previewRef.current.pages.find(page => page.id === activePageId)?.id ?? previewRef.current.pages[0]?.id ?? "";
  }

  /** Run one interaction through the shared preview runtime and publish its result. */
  function runEvent(eventName: string, payload: Record<string, unknown>, label: string) {
    const outcome = runPreviewEvent(previewRef.current, { pageId: pageId(), eventName, payload });
    previewRef.current = outcome.project;
    setPreview(outcome.project);
    if (outcome.pageId !== pageId()) setActivePageId(outcome.pageId);
    pushLog("event", label + (outcome.status === "completed" ? "" : ` — ${outcome.status}`));
    outcome.warnings.forEach(warning => pushLog("warning", warning));
    outcome.messages.forEach(message => { showToast(message); pushLog("message", message); });
  }

  function activateComponent(component: NovaComponent) {
    const defaultEvent = component.type === "button" ? "component.click" : "component.tap";
    const eventName = typeof component.props.onClickEvent === "string" && component.props.onClickEvent.trim() ? component.props.onClickEvent.trim() : defaultEvent;
    runEvent(eventName, { componentId: component.id, componentType: component.type, text: typeof component.props.text === "string" ? component.props.text : "" }, `${eventName} · ${typeof component.props.text === "string" && component.props.text ? component.props.text : component.type}`);
  }

  function changeComponent(component: NovaComponent, value: string) {
    const configured = component.props.onChangeEvent;
    const eventName = typeof configured === "string" && configured.trim() ? configured.trim() : "component.change";
    runEvent(eventName, { componentId: component.id, componentType: component.type, value }, `${eventName} · "${value.slice(0, 24)}"`);
  }

  function resetPreview() {
    const restored = structuredClone(initialProject);
    previewRef.current = restored;
    setPreview(restored);
    setActivePageId(restored.pages[0]?.id ?? "");
    setLog([]);
    setToast("");
    pushLog("event", "Preview reset to the last saved project state.");
  }

  const variableEntries = useMemo(() => Object.entries(preview.variables ?? {}), [preview.variables]);

  return (
    <div className="preview-studio">
      <header className="editor-topbar">
        <button className="editor-back" onClick={onBack} aria-label="Back to design editor"><ArrowLeft size={18}/></button>
        <div className="editor-project-title"><span className="editor-brand">NOVA <b>STUDIO</b></span><i/> <strong>{preview.name}</strong></div>
        <div className="editor-actions">
          <button className="logic-open-button" onClick={resetPreview}><RotateCcw size={14}/> Reset</button>
          <button className="history-button theme-toggle" onClick={onToggleTheme} aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"} aria-pressed={theme === "dark"} title={theme === "dark" ? "Light theme" : "Dark theme"}>{theme === "dark" ? <Sun size={15}/> : <Moon size={15}/>}</button>
        </div>
      </header>

      <div className="preview-toolbar">
        <div className="preview-device-group" role="group" aria-label="Preview device">
          {(Object.keys(DEVICES) as DeviceKey[]).map(key => {
            const item = DEVICES[key];
            const Icon = item.icon;
            return <button key={key} className={device === key ? "preview-device active" : "preview-device"} aria-pressed={device === key} onClick={() => setDevice(key)} title={`${item.label} · ${item.portrait.width}×${item.portrait.height}`}><Icon size={14}/><span>{item.label}</span></button>;
          })}
          <button className="preview-device" onClick={() => setLandscape(value => !value)} aria-pressed={landscape} title={landscape ? "Switch to portrait" : "Switch to landscape"}><RotateCcw size={14} className={landscape ? "rotated" : ""}/><span>{landscape ? "Landscape" : "Portrait"}</span></button>
        </div>
        <label className="preview-zoom">Zoom
          <input type="range" min={50} max={150} step={10} value={zoom} onChange={event => setZoom(Number(event.target.value))} aria-label="Preview zoom"/>
          <span>{zoom}%</span>
        </label>
        <select className="preview-page-select" aria-label="Preview page" value={activePage?.id ?? ""} onChange={event => setActivePageId(event.target.value)}>
          {preview.pages.map(page => <option key={page.id} value={page.id}>{page.name}</option>)}
        </select>
      </div>

      <div className="preview-stage">
        <div className="preview-stage-scroll">
          <div className="preview-device-frame" style={{ width: frameWidth, height: frameHeight, transform: `scale(${zoom / 100})` }}>
            <div className="preview-device-notch" aria-hidden="true"/>
            <div className={"preview-screen" + (scrollable ? " scrollable" : "")} style={{ background: pageBackground, padding: pagePadding }}>
              {activePage?.components.length ? activePage.components.map(component => (
                <PreviewComponent key={component.id} component={component} selectedId={null} onSelect={() => {}} onActivate={activateComponent} onInputChange={changeComponent} onMove={() => {}} onDragStart={() => {}} onDragEnd={() => {}} draggedId={null} assets={assetUrls} previewMode/>
              )) : <div className="preview-empty">This screen has no elements yet.</div>}
            </div>
            {toast ? <div className="preview-toast" role="status">{toast}</div> : null}
          </div>
          <p className="preview-frame-caption">{frameWidth} × {frameHeight} px · {DEVICES[device].label} · transitions stop at {MAX_TRANSITIONS}</p>
        </div>

        <aside className="preview-side">
          <h3>Runtime</h3>
          <p className="preview-stat"><span>Screen</span><b>{activePage?.name ?? "—"}</b></p>
          <p className="preview-stat"><span>Elements</span><b>{activePage ? countElements(activePage.components) : 0}</b></p>
          <p className="preview-stat"><span>Variables</span><b>{variableEntries.length}</b></p>
          {variableEntries.length ? <ul className="preview-variables">{variableEntries.map(([key, value]) => <li key={key}><code>{key}</code><span>{String(value)}</span></li>)}</ul> : null}
          <div className="preview-log">
            <div className="layer-panel-heading"><div><span className="editor-kicker">EVENTS</span><b>Activity</b></div><span>{log.length}</span></div>
            {log.length ? <ul>{log.map(entry => <li key={entry.id} className={`preview-log-${entry.kind}`}>{entry.kind === "warning" ? <AlertTriangle size={12}/> : entry.kind === "message" ? <Info size={12}/> : null}<span>{entry.text}</span></li>)}</ul> : <p className="layer-empty">Interact with the preview: taps, clicks and input changes run your logic graphs here.</p>}
          </div>
          <p className="logic-inspector-copy">Preview runs the same logic runtime as the editor. Changes stay local — use Save in the design editor to keep them.</p>
        </aside>
      </div>
    </div>
  );
}

function countElements(items: NovaComponent[]): number {
  return items.reduce((total, item) => total + 1 + (item.children?.length ? countElements(item.children) : 0), 0);
}
