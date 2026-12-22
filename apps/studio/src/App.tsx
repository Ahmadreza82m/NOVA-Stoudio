import { useEffect, useRef, useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, Blocks, Check, ChevronRight, Code2, FolderKanban, Layers3, MoreHorizontal, Moon, Plus, Search, Settings2, Sparkles, Sun, Trash2, Workflow, X } from "lucide-react";
import { createEmptyProject, parseProjectBundle, serializeProjectBundle, type NovaProject, type NovaComponent } from "@nova/project-core";
import { assetRepository, projectRepository } from "./lib/projectRepository";
import { buildNativeProjectZip, downloadBlob, nativeZipFileName } from "./lib/nativeExport";
import VisualEditor from "./VisualEditor";
import LogicStudio from "./LogicStudio";
import DataStudio from "./DataStudio";
import CodeStudio from "./CodeStudio";
import PreviewStudio from "./PreviewStudio";
import AISTudio from "./AISTudio";

type Notice = { kind: "success" | "error"; text: string };
function App() {
  const [theme, setTheme] = useState<"light" | "dark">(() => { try { return localStorage.getItem("nova-theme") === "dark" ? "dark" : "light"; } catch { return "light"; } });
  const [projects, setProjects] = useState<NovaProject[]>([]);
  const [activeProject, setActiveProject] = useState<NovaProject | null>(null);
  const [activeStudio, setActiveStudio] = useState<"design" | "logic" | "data" | "code" | "preview" | "ai">("design");
  const [ready, setReady] = useState(false);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [creatingProject, setCreatingProject] = useState(false);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const createInFlightRef = useRef(false);
  const createModalRef = useRef<HTMLElement>(null);
  const createTriggerRef = useRef<HTMLButtonElement>(null);
  const wasCreatingRef = useRef(false);
  useEffect(() => {
    if (creating && !wasCreatingRef.current) {
      const focusTarget = createModalRef.current?.querySelector<HTMLElement>("input:not(:disabled)");
      focusTarget?.focus();
    } else if (!creating && wasCreatingRef.current) {
      createTriggerRef.current?.focus();
    }
    wasCreatingRef.current = creating;
  }, [creating]);

  async function refresh() {
    const items = await projectRepository.list();
    setProjects(items);
  }
  useEffect(() => { document.documentElement.dataset.theme = theme; try { localStorage.setItem("nova-theme", theme); } catch { /* Theme remains active for this session. */ } }, [theme]);
  useEffect(() => {
    if (!menuId) return;
    const menu = Array.from(document.querySelectorAll<HTMLElement>("[data-project-menu]")).find(candidate => candidate.dataset.projectMenu === menuId);
    menu?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Element && !target.closest(".card-menu-wrap")) setMenuId(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setMenuId(null);
      document.querySelectorAll<HTMLButtonElement>("[data-project-menu-trigger]").forEach(button => {
        if (button.dataset.projectMenuTrigger === menuId) button.focus();
      });
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuId]);
  useEffect(() => { refresh().then(() => setReady(true)).catch(e => { setNotice({kind:"error",text:e.message}); setReady(true); }); }, []);
  async function createProject() {
    if (createInFlightRef.current) return;
    if (name.trim().length > 120) {
      setNotice({kind:"error",text:"Project names must be 120 characters or fewer."});
      return;
    }
    createInFlightRef.current = true;
    setCreatingProject(true);
    try {
      const project = createEmptyProject(name.trim() || "Untitled project");
      await projectRepository.save(project);
      setName("");
      setCreating(false);
      try {
        await refresh();
        setNotice({kind:"success",text:"Project created and saved on this device."});
      } catch {
        setNotice({kind:"error",text:"Project was created and saved, but the dashboard could not refresh. Reload the page to see it."});
      }
    } catch (error) {
      setNotice({kind:"error",text:error instanceof Error ? error.message : "Could not create this project."});
    } finally {
      createInFlightRef.current = false;
      setCreatingProject(false);
    }
  }
  async function deleteProject(project: NovaProject) {
    if (!window.confirm(`Delete “${project.name}”? This cannot be undone.`)) return;
    const sharedAssetIds = new Set(projects.filter(item => item.id !== project.id).flatMap(item => item.resources.filter(resource => resource.kind === "image").map(resource => resource.id)));
    const assetsToDelete = project.resources.filter(resource => resource.kind === "image" && !sharedAssetIds.has(resource.id));
    try {
      await projectRepository.remove(project.id);
    } catch (error) {
      setNotice({kind:"error",text:error instanceof Error ? error.message : "Could not delete this project."});
      return;
    }
    setMenuId(null);
    const cleanup = await Promise.all(assetsToDelete.map(resource => assetRepository.remove(resource.id).then(() => true).catch(() => false)));
    try {
      await refresh();
      setNotice(cleanup.some(ok => !ok)
        ? {kind:"error",text:"Project deleted, but some unused image files could not be cleaned up."}
        : {kind:"success",text:"Project and its unused local images deleted."});
    } catch {
      setNotice({kind:"error",text:"Project was deleted, but the dashboard could not refresh. Reload the page to update the list."});
    }
  }
  async function renameProject(project: NovaProject) {
    const next = window.prompt("Project name", project.name);
    if (next === null || !next.trim()) return;
    if (next.trim().length > 120) {
      setNotice({kind:"error",text:"Project names must be 120 characters or fewer."});
      return;
    }
    try {
      await projectRepository.save({...project,name:next.trim(),updatedAt:new Date().toISOString()});
    } catch (error) {
      setNotice({kind:"error",text:error instanceof Error ? error.message : "Could not rename this project."});
      return;
    }
    setMenuId(null);
    try {
      await refresh();
      setNotice({kind:"success",text:"Project renamed successfully."});
    } catch {
      setNotice({kind:"error",text:"Project was renamed and saved, but the dashboard could not refresh. Reload the page to update the list."});
    }
  }
  function blobToBase64(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result ?? "");
        const comma = result.indexOf(",");
        if (comma < 0) reject(new Error("Could not encode an image asset."));
        else resolve(result.slice(comma + 1));
      };
      reader.onerror = () => reject(reader.error ?? new Error("Could not read an image asset."));
      reader.readAsDataURL(blob);
    });
  }
  function base64ToBlob(data: string, mimeType: string): Blob {
    const binary = atob(data);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mimeType });
  }
  async function exportProject(project: NovaProject) {
    try {
      const imageResources = project.resources.filter(item => item.kind === "image");
      if (imageResources.length > 1000) throw new Error("A project cannot export more than 1000 image assets.");
      const exportFiles: { id: string; mimeType: string; blob: Blob }[] = [];
      let estimatedBase64Size = 0;
      for (const resource of imageResources) {
        const blob = await assetRepository.get(resource.id);
        if (!blob) throw new Error(`Image “${resource.name}” is missing from local storage. Re-add it before exporting.`);
        const mimeType = blob.type || "image/png";
        if (!["image/png","image/jpeg","image/webp","image/gif","image/avif"].includes(mimeType)) throw new Error(`Image “${resource.name}” uses an unsupported format. Re-add it as PNG, JPEG, WebP, GIF or AVIF.`);
        estimatedBase64Size += Math.ceil(blob.size / 3) * 4;
        if (estimatedBase64Size > 80 * 1024 * 1024) throw new Error("The image assets exceed the 80 MB portable export limit. Remove some images and try again.");
        exportFiles.push({ id: resource.id, mimeType, blob });
      }
      const assets = [];
      for (const file of exportFiles) {
        assets.push({ id: file.id, mimeType: file.mimeType, dataBase64: await blobToBase64(file.blob) });
      }
      const blob = new Blob([serializeProjectBundle(project, assets)],{type:"application/json"});
      const url = URL.createObjectURL(blob); const a = document.createElement("a");
      a.href=url; a.download=`${project.name.toLowerCase().replace(/[^a-z0-9]+/g,"-") || "nova-project"}.nova.json`;
      document.body.appendChild(a); a.click(); a.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      setMenuId(null); setNotice({kind:"success",text:"Project exported with its image assets."});
    } catch (e) { setNotice({kind:"error",text:e instanceof Error ? e.message : "Project export failed."}); }
  }
  async function generateNativeProject(project: NovaProject) {
    try {
      const { blob, files } = await buildNativeProjectZip(project, import.meta.env.BASE_URL);
      downloadBlob(blob, nativeZipFileName(project));
      setMenuId(null);
      setNotice({kind:"success",text:`Native Android project generated (${files.length} files).`});
    } catch (e) { setNotice({kind:"error",text:e instanceof Error ? e.message : "Native project generation failed."}); }
  }
  async function importProject(file?: File) {
    if (!file) return;
    const storedIds: string[] = [];
    let projectPersisted = false;
    try {
      if (file.size > 100 * 1024 * 1024) throw new Error("Project files must be 100 MB or smaller.");
      const bundle = parseProjectBundle(await file.text());
      const idMap = new Map<string, string>();
      for (const asset of bundle.assets) idMap.set(asset.id, crypto.randomUUID());
      const importedResources = bundle.project.resources.map(resource => resource.kind === "image" && idMap.has(resource.id)
        ? { ...resource, id: idMap.get(resource.id)!, path: `indexeddb://assets/${idMap.get(resource.id)}` }
        : resource);
      const remapComponents = (items: NovaComponent[]): NovaComponent[] => items.map(item => ({
        ...item,
        props: { ...item.props, ...(typeof item.props.assetId === "string" && idMap.has(item.props.assetId) ? { assetId: idMap.get(item.props.assetId) } : {}) },
        ...(item.children ? { children: remapComponents(item.children) } : {})
      }));
      const imported: NovaProject = {
        ...bundle.project,
        id: crypto.randomUUID(),
        resources: importedResources,
        pages: bundle.project.pages.map(page => ({ ...page, components: remapComponents(page.components) })),
        updatedAt: new Date().toISOString()
      };
      for (const asset of bundle.assets) {
        const newId = idMap.get(asset.id)!;
        await assetRepository.save(newId, base64ToBlob(asset.dataBase64, asset.mimeType));
        storedIds.push(newId);
      }
      await projectRepository.save(imported);
      projectPersisted = true;
      try {
        await refresh();
        setNotice({kind:"success",text:bundle.assets.length ? `Project imported with ${bundle.assets.length} image asset(s).` : "Project imported successfully."});
      } catch {
        setNotice({kind:"error",text:"Project was imported and saved, but the dashboard could not refresh. Reload the page to see it."});
      }
    } catch (e) {
      if (!projectPersisted) await Promise.all(storedIds.map(id => assetRepository.remove(id).catch(() => undefined)));
      setNotice({kind:"error",text:e instanceof Error ? e.message : "Import failed."});
    }
    if (importRef.current) importRef.current.value="";
  }
  const visible = projects.filter(p => p.name.toLowerCase().includes(query.toLowerCase()));
  if (activeProject && activeStudio === "data") return <DataStudio key={activeProject.id} project={activeProject} theme={theme} onToggleTheme={() => setTheme(value => value === "dark" ? "light" : "dark")} onBack={() => { void projectRepository.get(activeProject.id).then(latest => { if (latest) setActiveProject(latest); setActiveStudio("design"); }).catch(() => setActiveStudio("design")); }} />;
  if (activeProject && activeStudio === "ai") return <AISTudio key={activeProject.id} project={activeProject} theme={theme} onToggleTheme={() => setTheme(value => value === "dark" ? "light" : "dark")} onBack={() => { void projectRepository.get(activeProject.id).then(latest => { if (latest) setActiveProject(latest); setActiveStudio("design"); }).catch(() => setActiveStudio("design")); }} />;
  if (activeProject && activeStudio === "preview") return <PreviewStudio key={activeProject.id} project={activeProject} theme={theme} onToggleTheme={() => setTheme(value => value === "dark" ? "light" : "dark")} onBack={() => { void projectRepository.get(activeProject.id).then(latest => { if (latest) setActiveProject(latest); setActiveStudio("design"); }).catch(() => setActiveStudio("design")); }} />;
  if (activeProject && activeStudio === "code") return <CodeStudio key={activeProject.id} project={activeProject} theme={theme} onToggleTheme={() => setTheme(value => value === "dark" ? "light" : "dark")} onBack={() => { void projectRepository.get(activeProject.id).then(latest => { if (latest) setActiveProject(latest); setActiveStudio("design"); }).catch(() => setActiveStudio("design")); }} />;
  if (activeProject && activeStudio === "logic") return <LogicStudio key={activeProject.id} project={activeProject} theme={theme} onToggleTheme={() => setTheme(value => value === "dark" ? "light" : "dark")} onBack={() => { void projectRepository.get(activeProject.id).then(latest => { if (latest) setActiveProject(latest); setActiveStudio("design"); }).catch(() => setActiveStudio("design")); }} />;
  if (activeProject) return <VisualEditor key={activeProject.updatedAt} project={activeProject} theme={theme} onToggleTheme={() => setTheme(value => value === "dark" ? "light" : "dark")} onOpenLogic={() => setActiveStudio("logic")} onOpenData={() => setActiveStudio("data")} onOpenCode={() => setActiveStudio("code")} onOpenPreview={() => setActiveStudio("preview")} onOpenAI={() => setActiveStudio("ai")} onBack={() => { setActiveProject(null); setActiveStudio("design"); void refresh(); }} />;
  return <main className="shell">
    <aside className="rail"><div className="brand-mark">N</div><button className="rail-button active" aria-label="Projects"><FolderKanban size={19}/></button><button className="rail-button" aria-label="Design studio — open a project first" title="Design studio — open a project first" disabled><Layers3 size={19}/></button><button className="rail-button" aria-label="Logic studio — open a project first" title="Logic studio — open a project first" disabled><Workflow size={19}/></button><button className="rail-button" aria-label="Code generation — use Generate native project on a project card" title="Code generation — use Generate native project on a project card" disabled><Code2 size={19}/></button><div className="rail-spacer"/><button className="rail-button" aria-label="Settings — not available yet" title="Settings — not available yet" disabled><Settings2 size={19}/></button><div className="avatar">AR</div></aside>
    <section className="workspace">
      <header className="topbar"><div className="wordmark">NOVA <span>STUDIO</span></div><div className="topbar-right"><span className="local-indicator"><i/> Saved locally</span><button className="icon-button" aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"} aria-pressed={theme === "dark"} title={theme === "dark" ? "Light theme" : "Dark theme"} onClick={() => setTheme(value => value === "dark" ? "light" : "dark")}><>{theme === "dark" ? <Sun size={17}/> : <Moon size={17}/>}</></button><button className="icon-button" aria-label="Search projects" onClick={()=>document.getElementById("project-search")?.focus()}><Search size={18}/></button></div></header>
      <div className="content">
        <div className="eyebrow"><span className="eyebrow-line"/> YOUR CREATIVE WORKSPACE</div>
        <div className="hero"><div><h1>Build something<br/><em>remarkable.</em></h1><p>Design, connect and build native Android experiences — all in one workspace.</p></div><div className="hero-orbit" aria-hidden="true"><div className="orbit-ring ring-one"/><div className="orbit-ring ring-two"/><div className="orbit-core"><Sparkles size={28}/></div><span className="orbit-dot dot-one"/><span className="orbit-dot dot-two"/></div></div>
        <div className="section-heading"><div><h2>Your projects <span className="count-pill">{projects.length}</span></h2><p>Your work is stored in this browser on this device.</p></div><button ref={createTriggerRef} className="primary-button" onClick={()=>setCreating(true)}><Plus size={17}/> New project</button></div>
        <div className="toolbar"><label className="search-field"><Search size={16}/><input id="project-search" aria-label="Search projects" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search projects…"/></label><button className="subtle-button" onClick={()=>importRef.current?.click()}><ArrowUpFromLine size={15}/> Import</button><input ref={importRef} hidden type="file" accept=".json,.nova.json,application/json" onChange={e=>importProject(e.target.files?.[0])}/></div>
        {!ready ? <div className="empty-state"><div className="loading-mark"/></div> : visible.length ? <div className="project-grid">{visible.map((project,index)=><article className="project-card" key={project.id}><div className="card-top"><div className={index%2===0?"project-icon blue":"project-icon violet"}><Blocks size={20}/></div><div className="card-menu-wrap"><button className="more-button" aria-label={`Actions for ${project.name}`} aria-haspopup="menu" aria-expanded={menuId===project.id} data-project-menu-trigger={project.id} onClick={()=>setMenuId(menuId===project.id?null:project.id)}><MoreHorizontal size={19}/></button>{menuId===project.id&&<div className="menu-popover" role="menu" data-project-menu={project.id} onKeyDown={e=>{if(!["ArrowDown","ArrowUp","Home","End"].includes(e.key))return;const items=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)'));if(!items.length)return;e.preventDefault();const current=items.indexOf(document.activeElement as HTMLButtonElement);const next=e.key==="Home"?0:e.key==="End"?items.length-1:e.key==="ArrowDown"?(current+1+items.length)%items.length:(current-1+items.length)%items.length;items[next].focus();}}><button role="menuitem" onClick={()=>renameProject(project)}>Rename</button><button role="menuitem" onClick={()=>exportProject(project)}>Export project</button><button role="menuitem" onClick={()=>void generateNativeProject(project)}>Generate native project</button><button role="menuitem" className="danger-action" onClick={()=>deleteProject(project)}><Trash2 size={14}/> Delete</button></div>}</div></div><h3>{project.name}</h3><p>Android · Jetpack Compose</p><div className="card-bottom"><span>Updated {new Date(project.updatedAt).toLocaleDateString()}</span><button className="open-button" aria-label={`Open ${project.name}`} onClick={()=>setActiveProject(project)}><ChevronRight size={17}/></button></div></article>)}</div> : <div className="empty-state"><div className="empty-icon"><Layers3 size={24}/></div><h3>{query?"No matching projects":"Your workspace is ready"}</h3><p>{query?"Try another project name.":"Create your first project or import an existing NOVA project file."}</p>{!query&&<button className="primary-button" onClick={()=>setCreating(true)}><Plus size={16}/> Create your first project</button>}</div>}
        <div className="bottom-grid"><section className="feature-panel"><div className="feature-icon"><Sparkles size={18}/></div><div><span className="panel-kicker">THE NOVA WORKFLOW</span><h3>From first idea to native app.</h3><p>Build with a shared project model designed for visual editing and real Kotlin output.</p></div></section><section className="system-panel"><div className="system-title"><span>PLATFORM STATUS</span><span className="system-state"><i/> CORE FOUNDATION</span></div><div className="system-row"><Layers3 size={16}/><span>Local project storage</span><b className="state-ready"><Check size={12}/> Active</b></div><div className="system-row"><Code2 size={16}/><span>Kotlin generator</span><b className="state-ready"><Check size={12}/> Active</b></div></section></div>
        <footer><span>NOVA STUDIO <b>0.1.1 · CORE FOUNDATION</b></span><span>Designed for ideas without limits.</span></footer>
      </div>
    </section>
    {creating&&<div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget&&!creatingProject)setCreating(false)}}><section ref={createModalRef} className="create-modal" role="dialog" aria-modal="true" aria-labelledby="create-project-title" onKeyDown={e=>{if(e.key==="Escape"&&!creatingProject){e.preventDefault();setCreating(false);return;}if(e.key==="Tab"){const focusable=Array.from(e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),[href],[tabindex]:not([tabindex="-1"])'));if(!focusable.length)return;const first=focusable[0],last=focusable[focusable.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}}}><button className="modal-close" disabled={creatingProject} onClick={()=>setCreating(false)} aria-label="Close"><X size={18}/></button><div className="modal-icon"><Plus size={20}/></div><span className="panel-kicker">NEW ANDROID PROJECT</span><h2 id="create-project-title">Start with an idea.</h2><p>Your project will be saved locally. You can export it any time.</p><label className="name-label">Project name<input autoFocus value={name} onChange={e=>setName(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!creatingProject)void createProject()}} placeholder="e.g. My next app"/></label><div className="modal-actions"><button className="subtle-button" disabled={creatingProject} onClick={()=>setCreating(false)}>Cancel</button><button className="primary-button" disabled={creatingProject} onClick={()=>void createProject()}>{creatingProject?<span className="loading-mark"/>:<Plus size={16}/>} {creatingProject?"Creating…":"Create project"}</button></div></section></div>}
    {notice&&<div className={`toast ${notice.kind}`} role={notice.kind==="error"?"alert":"status"} aria-live={notice.kind==="error"?"assertive":"polite"}><span>{notice.kind==="success"?<Check size={16}/>:<X size={16}/>}</span>{notice.text}<button type="button" onClick={()=>setNotice(null)} aria-label="Dismiss notification"><X size={15}/></button></div>}
  </main>;
}
export default App;
