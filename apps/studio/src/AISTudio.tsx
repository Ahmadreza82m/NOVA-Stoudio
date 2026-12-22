import { useMemo, useRef, useState } from "react";
import type { NovaComponent, NovaProject } from "@nova/project-core";
import { AlertTriangle, ArrowLeft, Check, Info, Loader2, Moon, Save, Sparkles, Sun, Wand2 } from "lucide-react";
import { projectRepository } from "./lib/projectRepository";
import { countComponents, instantiateComponent } from "./lib/componentLibrary";
import {
  AI_GENERATION_LIMITS,
  buildAiRequest,
  buildSystemPrompt,
  buildUserPrompt,
  countGenerated,
  describeAiFailure,
  insertionPlanRejection,
  parseGeneration,
  readAssistantReply,
  requestRejection
} from "./lib/aiStudio";

type Props = { project: NovaProject; theme: "light" | "dark"; onToggleTheme: () => void; onBack: () => void };

type Status = "idle" | "running" | "done" | "error";
type LogEntry = { id: number; kind: "event" | "message" | "warning"; text: string };

const uid = () => globalThis.crypto?.randomUUID?.() ?? `ai-${Date.now()}-${Math.random().toString(36).slice(2)}`;

const QUICK_REQUESTS = [
  "A login screen with email and password fields and a sign-in button",
  "A profile page with an avatar, name, bio and a settings button",
  "A settings list with switches for notifications, dark mode and offline mode"
];

function countProjectElements(project: NovaProject): number {
  return project.pages.reduce((total, page) => total + page.components.reduce((sum, component) => sum + countComponents(component), 0), 0);
}

/**
 * AI Studio: sends the designer's request to a provider configured in Data
 * Studio, parses the model's component JSON, and inserts the result into a
 * screen of the working project. Every failure mode is reported honestly.
 */
export default function AISTudio({ project: initialProject, theme, onToggleTheme, onBack }: Props) {
  const [project, setProject] = useState<NovaProject>(() => structuredClone(initialProject));
  const [saved, setSaved] = useState(true);
  const [providerId, setProviderId] = useState(initialProject.aiProviders?.[0]?.id ?? "");
  const [apiKey, setApiKey] = useState("");
  const [prompt, setPrompt] = useState("");
  const [targetPageId, setTargetPageId] = useState(initialProject.pages[0]?.id ?? "");
  const [status, setStatus] = useState<Status>("idle");
  const [result, setResult] = useState<{ components: NovaComponent[]; warnings: string[] } | null>(null);
  const [error, setError] = useState("");
  const [log, setLog] = useState<LogEntry[]>([]);
  const logIdRef = useRef(0);

  const providers = project.aiProviders ?? [];
  const provider = providers.find(item => item.id === providerId) ?? providers[0];
  const targetPage = project.pages.find(page => page.id === targetPageId) ?? project.pages[0];
  const existingCount = useMemo(() => countProjectElements(project), [project]);
  const generatedCount = result ? countGenerated(result.components) : 0;
  const rejection = requestRejection(provider, apiKey, prompt);

  function pushLog(kind: LogEntry["kind"], text: string) {
    logIdRef.current += 1;
    const entry: LogEntry = { id: logIdRef.current, kind, text };
    setLog(current => [entry, ...current].slice(0, 40));
  }

  async function generate() {
    if (status === "running" || !provider) return;
    const blocked = requestRejection(provider, apiKey, prompt);
    if (blocked) { setError(blocked); pushLog("warning", blocked); return; }
    setStatus("running");
    setError("");
    setResult(null);
    pushLog("event", `Requesting ${provider.name} (${provider.model})…`);
    try {
      const plan = buildAiRequest(provider, {
        apiKey,
        messages: [
          { role: "system", content: buildSystemPrompt() },
          { role: "user", content: buildUserPrompt(project, targetPage?.name ?? "", prompt) }
        ]
      });
      if (!plan.url) { throw new Error("This provider has no endpoint URL. Set one in Data Studio."); }
      let response: Response;
      try {
        response = await fetch(plan.url, { method: plan.method, headers: plan.headers, body: plan.body });
      } catch {
        // TypeError from fetch: unreachable host, blocked CORS, offline device.
        throw new Error(describeAiFailure(null, ""));
      }
      const text = await response.text();
      if (!response.ok) throw new Error(describeAiFailure(response.status, text));
      let payload: unknown;
      try { payload = JSON.parse(text); } catch { throw new Error("The provider returned a non-JSON response."); }
      const reply = readAssistantReply(payload);
      if (!reply) throw new Error("The provider reply contained no text content.");
      const parsed = parseGeneration(reply, uid);
      if ("error" in parsed) throw new Error(parsed.error);
      if (!parsed.components.length) throw new Error("The model returned no usable components.");
      setResult({ components: parsed.components, warnings: parsed.warnings });
      setStatus("done");
      pushLog("message", `Generated ${countGenerated(parsed.components)} components.`);
      parsed.warnings.forEach(warning => pushLog("warning", warning));
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "The request failed for an unknown reason.";
      setStatus("error");
      setError(message);
      pushLog("warning", message);
    }
  }

  function insertResult() {
    if (!result?.components.length || !targetPage) return;
    const budget = insertionPlanRejection(existingCount, generatedCount);
    if (budget) { setError(budget); pushLog("warning", budget); return; }
    const maxDepth = Math.max(...result.components.map(item => depthOf(item)));
    if (maxDepth > 64) {
      const message = "The maximum component nesting depth is 64 levels.";
      setError(message);
      pushLog("warning", message);
      return;
    }
    const clones = result.components.map(component => instantiateComponent(component, uid));
    setProject(current => ({
      ...current,
      pages: current.pages.map(page => page.id === targetPage.id ? { ...page, components: [...page.components, ...clones] } : page),
      updatedAt: new Date().toISOString()
    }));
    setSaved(false);
    pushLog("message", `Inserted ${countGenerated(clones)} components into “${targetPage.name}”.`);
  }

  async function save() {
    try {
      const next: NovaProject = { ...project, updatedAt: new Date().toISOString() };
      await projectRepository.save(next);
      setProject(next);
      setSaved(true);
      pushLog("message", "Project saved on this device.");
      return true;
    } catch {
      pushLog("warning", "Saving failed. Your changes are still on screen — try again.");
      return false;
    }
  }

  async function goBack() {
    if (!saved) await save();
    onBack();
  }

  return (
    <div className="ai-studio">
      <header className="editor-topbar">
        <button className="editor-back" onClick={() => void goBack()} aria-label="Back to design editor"><ArrowLeft size={18}/></button>
        <div className="editor-project-title"><span className="editor-brand">NOVA <b>STUDIO</b></span><i/> <strong>{project.name}</strong></div>
        <div className="editor-actions">
          <span className={"save-state" + (saved ? "" : " unsaved")}>{saved ? <><Check size={12}/> Saved on this device</> : <><i className="unsaved-dot"/> Unsaved changes</>}</span>
          <button className="logic-open-button" onClick={() => void save()} disabled={saved}><Save size={14}/> Save</button>
          <button className="history-button theme-toggle" onClick={onToggleTheme} aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"} aria-pressed={theme === "dark"} title={theme === "dark" ? "Light theme" : "Dark theme"}>{theme === "dark" ? <Sun size={15}/> : <Moon size={15}/>}</button>
        </div>
      </header>

      <div className="ai-toolbar">
        <span className="editor-kicker">AI STUDIO</span>
        <b>Generate screen elements from a description</b>
        <span className="ai-toolbar-note">Providers are managed in the Data studio · {providers.length} configured</span>
      </div>

      <div className="ai-layout">
        <section className="ai-panel">
          <h3>Request</h3>
          {providers.length ? <>
            <label className="ai-field">Provider
              <select value={provider?.id ?? ""} onChange={event => { setProviderId(event.target.value); setError(""); }}>
                {providers.map(item => <option key={item.id} value={item.id}>{item.name} · {item.model}</option>)}
              </select>
            </label>
            <label className="ai-field">API key
              <input type="password" value={apiKey} autoComplete="off" spellCheck={false} placeholder={provider?.kind === "local" ? "Not required for local providers" : "sk-…"} onChange={event => setApiKey(event.target.value)}/>
            </label>
            <p className="ai-field-note">The key stays in memory for this session only — it is never written to your project or to device storage.</p>
            <label className="ai-field">What should the screen contain?
              <textarea value={prompt} maxLength={AI_GENERATION_LIMITS.promptLength} rows={6} placeholder="Describe the elements you want…" onChange={event => { setPrompt(event.target.value); setError(""); }}/>
            </label>
            <div className="ai-quick">
              {QUICK_REQUESTS.map(request => <button key={request} type="button" onClick={() => setPrompt(request)} title={request}><Wand2 size={12}/> {request.split(" ").slice(0, 3).join(" ")}…</button>)}
            </div>
            <label className="ai-field">Insert into screen
              <select value={targetPage?.id ?? ""} onChange={event => setTargetPageId(event.target.value)}>
                {project.pages.map(page => <option key={page.id} value={page.id}>{page.name}</option>)}
              </select>
            </label>
            <button className="ai-generate" onClick={() => void generate()} disabled={status === "running" || !!rejection}>
              {status === "running" ? <><Loader2 size={14} className="ai-spin"/> Generating…</> : <><Sparkles size={14}/> Generate</>}
            </button>
            {rejection && status !== "running" ? <p className="ai-rejection">{rejection}</p> : null}
            {provider ? <p className="ai-field-note">Endpoint: {provider.endpoint?.trim() || (provider.kind === "openai" ? "https://api.openai.com/v1/chat/completions" : provider.kind === "anthropic" ? "https://api.anthropic.com/v1/messages" : "not set")}</p> : null}
          </> : <div className="ai-empty">
            <Sparkles size={20}/>
            <b>No AI provider configured</b>
            <p>Open the Data studio, add a provider under the AI tab (OpenAI, Anthropic or a local endpoint), then come back here to generate screen elements.</p>
          </div>}
        </section>

        <section className="ai-panel ai-result">
          <h3>Result</h3>
          {status === "error" && error ? <div className="ai-error" role="alert"><AlertTriangle size={14}/><span>{error}</span></div> : null}
          {result ? <>
            <div className="ai-summary">
              <span><b>{generatedCount}</b> components ready</span>
              <span><b>{existingCount}</b> in project</span>
              <span><b>{project.pages.length}</b> screens</span>
            </div>
            {result.warnings.length ? <ul className="ai-warnings">{result.warnings.map((warning, index) => <li key={index}><Info size={12}/>{warning}</li>)}</ul> : null}
            <ul className="ai-tree">
              {result.components.map(component => <TreeRow key={component.id} component={component} depth={0}/>)}
            </ul>
            <div className="ai-actions">
              <button className="ai-generate" onClick={insertResult}><Sparkles size={14}/> Insert into “{targetPage?.name ?? "screen"}”</button>
              <span className="ai-hint">Inserting adds {generatedCount} elements to {existingCount} existing ones.</span>
            </div>
          </> : status === "running" ? <p className="ai-hint">Waiting for the provider… large screens can take several seconds.</p> : <p className="ai-hint">Generated components appear here for review before anything touches your project.</p>}
        </section>

        <aside className="ai-panel ai-log">
          <h3>Activity</h3>
          {log.length ? <ul>{log.map(entry => <li key={entry.id} className={`preview-log-${entry.kind}`}>{entry.kind === "warning" ? <AlertTriangle size={12}/> : entry.kind === "message" ? <Check size={12}/> : null}<span>{entry.text}</span></li>)}</ul> : <p className="ai-hint">Requests, replies and insertions are listed here.</p>}
        </aside>
      </div>
    </div>
  );
}

function depthOf(component: NovaComponent): number {
  if (!component.children?.length) return 1;
  return 1 + Math.max(...component.children.map(depthOf));
}

function TreeRow({ component, depth }: { component: NovaComponent; depth: number }) {
  const label = typeof component.props.text === "string" && component.props.text.trim() ? component.props.text : typeof component.props.placeholder === "string" ? component.props.placeholder : "";
  return <li style={{ paddingLeft: depth * 14 }}>
    <code>{component.type}</code>
    {label ? <span>{label}</span> : null}
    {component.children?.length ? <ul>{component.children.map(child => <TreeRow key={child.id} component={child} depth={depth + 1}/>)}</ul> : null}
  </li>;
}
