import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Check, Clipboard, Download, FileCode2, Moon, Package, Search, Sun, AlertTriangle } from "lucide-react";
import { validateProject, type NovaProject } from "@nova/project-core";
import { generateAndroidProject } from "@nova/nova-codegen";
import { buildNativeProjectZip, copyText, downloadBlob, nativeZipFileName } from "./lib/nativeExport";

type Props = { project: NovaProject; theme: "light" | "dark"; onToggleTheme: () => void; onBack: () => void };

const formatBytes = (bytes: number) => bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;

/**
 * Code Generator Studio: shows the real Kotlin/Gradle project the generator
 * produces for the current document, file by file, and lets the user inspect,
 * copy, save and download it (single file or the full buildable ZIP).
 */
export default function CodeStudio({ project, theme, onToggleTheme, onBack }: Props) {
  const files = useMemo(() => {
    try {
      return { list: generateAndroidProject(project), error: null as string | null };
    } catch (e) {
      return { list: [] as ReturnType<typeof generateAndroidProject>, error: e instanceof Error ? e.message : "Code generation failed." };
    }
  }, [project]);

  const issues = useMemo(() => validateProject(project), [project]);
  const [selectedPath, setSelectedPath] = useState<string | null>(files.list[0]?.path ?? null);
  const [query, setQuery] = useState("");
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const copyTimer = useRef<number | null>(null);

  useEffect(() => () => { if (copyTimer.current !== null) window.clearTimeout(copyTimer.current); }, []);

  // The project can change while this studio is open (autosave, re-import):
  // fall back to the first generated file when the selection no longer exists.
  const selected = files.list.find(file => file.path === selectedPath) ?? files.list[0] ?? null;
  useEffect(() => {
    if (selected && selected.path !== selectedPath) setSelectedPath(selected.path);
  }, [selected, selectedPath]);

  const visibleFiles = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle ? files.list.filter(file => file.path.toLowerCase().includes(needle)) : files.list;
  }, [files.list, query]);

  const totalBytes = useMemo(() => files.list.reduce((sum, file) => sum + new TextEncoder().encode(file.content).length, 0), [files.list]);

  async function handleCopy() {
    if (!selected) return;
    const ok = await copyText(selected.content);
    setCopied(ok);
    setNotice(ok ? `Copied ${selected.path}` : "Clipboard is unavailable in this browser.");
    if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopied(false), 2000);
  }

  function handleDownloadFile() {
    if (!selected) return;
    const name = selected.path.split("/").pop() ?? "file.kt";
    downloadBlob(new Blob([selected.content], { type: "text/plain;charset=utf-8" }), name);
    setNotice(`Downloaded ${name}`);
  }

  async function handleDownloadZip() {
    setDownloading(true);
    setNotice(null);
    try {
      const { blob, files: generated } = await buildNativeProjectZip(project, import.meta.env.BASE_URL);
      downloadBlob(blob, nativeZipFileName(project));
      setNotice(`Native Android project generated (${generated.length} files + Gradle wrapper).`);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Native project generation failed.");
    } finally {
      setDownloading(false);
    }
  }

  const lineCount = selected ? selected.content.split("\n").length : 0;

  return (
    <main className="editor-shell logic-shell code-shell">
      <header className="editor-topbar">
        <button className="editor-back" onClick={onBack} aria-label="Back to design editor"><ArrowLeft size={18}/></button>
        <div className="editor-project-title"><span className="editor-brand">NOVA <b>STUDIO</b></span><i/><strong>{project.name}</strong></div>
        <div className="editor-actions">
          <button className="logic-open-button" onClick={handleCopy} disabled={!selected || copied}>
            {copied ? <Check size={14}/> : <Clipboard size={14}/>} {copied ? "Copied" : "Copy file"}
          </button>
          <button className="logic-open-button" onClick={handleDownloadFile} disabled={!selected}><Download size={14}/> File</button>
          <button className="logic-open-button" onClick={() => void handleDownloadZip()} disabled={downloading}>
            <Package size={14}/> {downloading ? "Packaging…" : "ZIP"}
          </button>
          <button className="history-button theme-toggle" onClick={onToggleTheme} aria-label="Toggle theme">{theme === "dark" ? "☀" : "☾"}</button>
        </div>
      </header>

      <div className="editor-heading">
        <div>
          <span className="editor-kicker">CODE GENERATOR</span>
          <h1>Generated Android project</h1>
          <p>Real Kotlin and Gradle output for this project. Every change you make in the studios changes these files.</p>
        </div>
        <div className="editor-heading-stats">
          <span><b>{files.list.length}</b> files</span>
          <span><b>{formatBytes(totalBytes)}</b> source</span>
          <span><b>{lineCount}</b> lines</span>
        </div>
      </div>

      {issues.length > 0 && <div className="code-warning" role="status">
        <AlertTriangle size={14}/>
        <span>{issues.length} validation {issues.length === 1 ? "issue" : "issues"} in this project — the generated project may not build until they are fixed.</span>
        <small>{issues[0]}</small>
      </div>}
      {files.error && <div className="code-warning" role="alert"><AlertTriangle size={14}/><span>{files.error}</span></div>}
      {notice && <div className="code-notice" role="status"><Check size={13}/>{notice}</div>}

      <div className="logic-workspace code-workspace">
        <aside className="logic-library code-files">
          <label className="code-search"><Search size={14}/><input aria-label="Filter generated files" value={query} onChange={event => setQuery(event.target.value)} placeholder="Filter files…"/></label>
          <div className="code-file-list" role="listbox" aria-label="Generated files">
            {visibleFiles.map(file => (
              <button key={file.path} role="option" aria-selected={file.path === selected?.path}
                className={`code-file${file.path === selected?.path ? " active" : ""}`}
                onClick={() => setSelectedPath(file.path)}>
                <FileCode2 size={13}/>
                <span className="code-file-copy"><b>{file.path.split("/").pop()}</b><small>{file.path.includes("/") ? file.path.slice(0, file.path.lastIndexOf("/")) : "project root"}</small></span>
              </button>
            ))}
            {visibleFiles.length === 0 && <p className="data-empty"><b>No matching files</b><span>Try another path fragment such as “gradle” or “Screen”.</span></p>}
          </div>
        </aside>

        <section className="code-viewer">
          {selected ? <>
            <div className="code-viewer-head">
              <div className="data-row-copy"><b>{selected.path}</b><small>{lineCount} lines · {formatBytes(new TextEncoder().encode(selected.content).length)}</small></div>
              <div className="data-mini-group">
                <button className="data-mini-button" onClick={() => void handleCopy()} disabled={copied}>{copied ? <Check size={13}/> : <Clipboard size={13}/>}{copied ? "Copied" : "Copy"}</button>
                <button className="data-mini-button" onClick={handleDownloadFile}><Download size={13}/> Save</button>
              </div>
            </div>
            <pre className="code-block" tabIndex={0}><code>
              {selected.content.split("\n").map((line, index) => (
                <span className="code-line" key={index}><span className="code-gutter" aria-hidden="true">{index + 1}</span>{line || " "}</span>
              ))}
            </code></pre>
          </> : <div className="data-empty"><FileCode2 size={26}/><b>No generated files</b><span>Fix the project so the generator can emit its Kotlin sources.</span></div>}
        </section>

        <aside className="logic-inspector code-summary">
          <span className="editor-kicker">GENERATOR</span>
          <h3>Output summary</h3>
          <div className="logic-stat"><b>{files.list.length}</b><span>Generated files</span></div>
          <div className="logic-stat"><b>{files.list.filter(file => file.path.endsWith(".kt")).length}</b><span>Kotlin sources</span></div>
          <div className="logic-stat"><b>{files.list.filter(file => file.path.endsWith(".kts")).length}</b><span>Gradle scripts</span></div>
          <div className="logic-stat"><b>{project.pages.length}</b><span>Screen composables</span></div>
          <div className="logic-stat"><b>{issues.length}</b><span>Validation issues</span></div>
          <div className="data-preview"><span className="editor-kicker">BUILD</span><code>./gradlew assembleRelease</code></div>
          <p className="code-hint">The ZIP includes the Gradle wrapper, so the downloaded project builds without a local Gradle install.</p>
        </aside>
      </div>
    </main>
  );
}
