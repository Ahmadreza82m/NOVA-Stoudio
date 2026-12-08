import { useEffect, useRef, useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, Blocks, Check, ChevronRight, Code2, FolderKanban, Layers3, MoreHorizontal, Plus, Search, Settings2, Sparkles, Trash2, Workflow, X } from "lucide-react";
import { createEmptyProject, parseProjectFile, serializeProject, type NovaProject } from "@nova/project-core";
import { projectRepository } from "./lib/projectRepository";
import VisualEditor from "./VisualEditor";

type Notice = { kind: "success" | "error"; text: string };
function App() {
  const [projects, setProjects] = useState<NovaProject[]>([]);
  const [activeProject, setActiveProject] = useState<NovaProject | null>(null);
  const [ready, setReady] = useState(false);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement>(null);

  async function refresh() { const items = await projectRepository.list(); setProjects(items); }
  useEffect(() => { refresh().then(() => setReady(true)).catch(e => { setNotice({kind:"error",text:e.message}); setReady(true); }); }, []);
  async function createProject() {
    const project = createEmptyProject(name || "Untitled project");
    await projectRepository.save(project); await refresh(); setName(""); setCreating(false);
    setNotice({kind:"success",text:"Project created and saved on this device."});
  }
  async function deleteProject(project: NovaProject) {
    if (!window.confirm(`Delete “${project.name}”? This cannot be undone.`)) return;
    await projectRepository.remove(project.id); await refresh(); setMenuId(null);
    setNotice({kind:"success",text:"Project deleted from this device."});
  }
  async function renameProject(project: NovaProject) {
    const next = window.prompt("Project name", project.name);
    if (!next?.trim()) return;
    await projectRepository.save({...project,name:next.trim(),updatedAt:new Date().toISOString()});
    await refresh(); setMenuId(null);
  }
  function exportProject(project: NovaProject) {
    const blob = new Blob([serializeProject(project)],{type:"application/json"});
    const url = URL.createObjectURL(blob); const a = document.createElement("a");
    a.href=url; a.download=`${project.name.toLowerCase().replace(/[^a-z0-9]+/g,"-") || "nova-project"}.nova.json`; a.click(); URL.revokeObjectURL(url); setMenuId(null);
  }
  async function importProject(file?: File) {
    if (!file) return;
    try {
      const project = parseProjectFile(await file.text());
      const imported = {...project,id:crypto.randomUUID(),updatedAt:new Date().toISOString()};
      await projectRepository.save(imported); await refresh();
      setNotice({kind:"success",text:"Project imported successfully."});
    } catch (e) { setNotice({kind:"error",text:e instanceof Error ? e.message : "Import failed."}); }
    if (importRef.current) importRef.current.value="";
  }
  const visible = projects.filter(p => p.name.toLowerCase().includes(query.toLowerCase()));
  if (activeProject) return <VisualEditor project={activeProject} onBack={() => { setActiveProject(null); void refresh(); }} />;\n  return <main className="shell">
    <aside className="rail"><div className="brand-mark">N</div><button className="rail-button active" aria-label="Projects"><FolderKanban size={19}/></button><button className="rail-button" aria-label="Design studio"><Layers3 size={19}/></button><button className="rail-button" aria-label="Logic studio"><Workflow size={19}/></button><button className="rail-button" aria-label="Code"><Code2 size={19}/></button><div className="rail-spacer"/><button className="rail-button" aria-label="Settings"><Settings2 size={19}/></button><div className="avatar">AR</div></aside>
    <section className="workspace">
      <header className="topbar"><div className="wordmark">NOVA <span>STUDIO</span></div><div className="topbar-right"><span className="local-indicator"><i/> Saved locally</span><button className="icon-button" aria-label="Search projects" onClick={()=>document.getElementById("project-search")?.focus()}><Search size={18}/></button></div></header>
      <div className="content">
        <div className="eyebrow"><span className="eyebrow-line"/> YOUR CREATIVE WORKSPACE</div>
        <div className="hero"><div><h1>Build something<br/><em>remarkable.</em></h1><p>Design, connect and build native Android experiences — all in one workspace.</p></div><div className="hero-orbit" aria-hidden="true"><div className="orbit-ring ring-one"/><div className="orbit-ring ring-two"/><div className="orbit-core"><Sparkles size={28}/></div><span className="orbit-dot dot-one"/><span className="orbit-dot dot-two"/></div></div>
        <div className="section-heading"><div><h2>Your projects <span className="count-pill">{projects.length}</span></h2><p>Your work is stored in this browser on this device.</p></div><button className="primary-button" onClick={()=>setCreating(true)}><Plus size={17}/> New project</button></div>
        <div className="toolbar"><label className="search-field"><Search size={16}/><input id="project-search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search projects…"/></label><button className="subtle-button" onClick={()=>importRef.current?.click()}><ArrowUpFromLine size={15}/> Import</button><input ref={importRef} hidden type="file" accept=".json,.nova.json,application/json" onChange={e=>importProject(e.target.files?.[0])}/></div>
        {!ready ? <div className="empty-state"><div className="loading-mark"/></div> : visible.length ? <div className="project-grid">{visible.map((project,index)=><article className="project-card" key={project.id}><div className="card-top"><div className={index%2===0?"project-icon blue":"project-icon violet"}><Blocks size={20}/></div><div className="card-menu-wrap"><button className="more-button" aria-label="Project actions" onClick={()=>setMenuId(menuId===project.id?null:project.id)}><MoreHorizontal size={19}/></button>{menuId===project.id&&<div className="menu-popover"><button onClick={()=>renameProject(project)}>Rename</button><button onClick={()=>exportProject(project)}>Export project</button><button className="danger-action" onClick={()=>deleteProject(project)}><Trash2 size={14}/> Delete</button></div>}</div></div><h3>{project.name}</h3><p>Android · Jetpack Compose</p><div className="card-bottom"><span>Updated {new Date(project.updatedAt).toLocaleDateString()}</span><button className="open-button" aria-label={`Open ${project.name}`} onClick={()=>setActiveProject(project)}><ChevronRight size={17}/></button></div></article>)}</div> : <div className="empty-state"><div className="empty-icon"><Layers3 size={24}/></div><h3>{query?"No matching projects":"Your workspace is ready"}</h3><p>{query?"Try another project name.":"Create your first project or import an existing NOVA project file."}</p>{!query&&<button className="primary-button" onClick={()=>setCreating(true)}><Plus size={16}/> Create your first project</button>}</div>}
        <div className="bottom-grid"><section className="feature-panel"><div className="feature-icon"><Sparkles size={18}/></div><div><span className="panel-kicker">THE NOVA WORKFLOW</span><h3>From first idea to native app.</h3><p>Build with a shared project model designed for visual editing and real Kotlin output.</p></div></section><section className="system-panel"><div className="system-title"><span>PLATFORM STATUS</span><span className="system-state"><i/> CORE FOUNDATION</span></div><div className="system-row"><Layers3 size={16}/><span>Local project storage</span><b className="state-ready"><Check size={12}/> Active</b></div><div className="system-row"><Code2 size={16}/><span>Kotlin generator</span><b>Planned</b></div></section></div>
        <footer><span>NOVA STUDIO <b>0.1.1 · CORE FOUNDATION</b></span><span>Designed for ideas without limits.</span></footer>
      </div>
    </section>
    {creating&&<div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setCreating(false)}}><section className="create-modal"><button className="modal-close" onClick={()=>setCreating(false)} aria-label="Close"><X size={18}/></button><div className="modal-icon"><Plus size={20}/></div><span className="panel-kicker">NEW ANDROID PROJECT</span><h2>Start with an idea.</h2><p>Your project will be saved locally. You can export it any time.</p><label className="name-label">Project name<input autoFocus value={name} onChange={e=>setName(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")void createProject()}} placeholder="e.g. My next app"/></label><div className="modal-actions"><button className="subtle-button" onClick={()=>setCreating(false)}>Cancel</button><button className="primary-button" onClick={()=>void createProject()}><Plus size={16}/> Create project</button></div></section></div>}
    {notice&&<div className={`toast ${notice.kind}`}><span>{notice.kind==="success"?<Check size={16}/>:<X size={16}/>}</span>{notice.text}<button onClick={()=>setNotice(null)} aria-label="Dismiss"><X size={15}/></button></div>}
  </main>;
}
export default App;
