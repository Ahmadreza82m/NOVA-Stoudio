import { ArrowUpRight, Blocks, Braces, Cloud, Code2, Command, FolderKanban, Layers3, Plus, Search, Settings2, Sparkles, Workflow } from "lucide-react";

const projects = [
  { name: "My first Android app", detail: "Android · Compose", updated: "Just now", status: "Draft", icon: Blocks },
  { name: "Untitled project", detail: "Android · Compose", updated: "Not started", status: "New", icon: Layers3 },
];

function App() {
  return (
    <main className="shell">
      <aside className="rail">
        <div className="brand-mark">N</div>
        <button className="rail-button active" aria-label="Projects"><FolderKanban size={19} /></button>
        <button className="rail-button" aria-label="Design studio"><Layers3 size={19} /></button>
        <button className="rail-button" aria-label="Logic studio"><Workflow size={19} /></button>
        <button className="rail-button" aria-label="Code"><Code2 size={19} /></button>
        <div className="rail-spacer" />
        <button className="rail-button" aria-label="Settings"><Settings2 size={19} /></button>
        <div className="avatar">AR</div>
      </aside>

      <section className="workspace">
        <header className="topbar">
          <div className="wordmark">NOVA <span>STUDIO</span></div>
          <div className="topbar-right"><span className="local-indicator"><i /> Local workspace</span><button className="icon-button" aria-label="Search"><Search size={18} /></button></div>
        </header>

        <div className="content">
          <div className="eyebrow"><span className="eyebrow-line" /> YOUR CREATIVE WORKSPACE</div>
          <div className="hero">
            <div>
              <h1>Build something<br /><em>remarkable.</em></h1>
              <p>One workspace for designing, shaping and building native Android experiences.</p>
            </div>
            <div className="hero-orbit" aria-hidden="true"><div className="orbit-ring ring-one" /><div className="orbit-ring ring-two" /><div className="orbit-core"><Command size={30} /></div><span className="orbit-dot dot-one" /><span className="orbit-dot dot-two" /></div>
          </div>

          <div className="section-heading">
            <div><h2>Your projects</h2><p>Pick up where you left off.</p></div>
            <button className="primary-button"><Plus size={17} /> New project</button>
          </div>

          <div className="project-grid">
            {projects.map((project, index) => {
              const Icon = project.icon;
              return <article className="project-card" key={project.name}>
                <div className="card-top"><div className={index === 0 ? "project-icon blue" : "project-icon violet"}><Icon size={20} /></div><span className="status">{project.status}</span></div>
                <h3>{project.name}</h3><p>{project.detail}</p>
                <div className="card-bottom"><span>{project.updated}</span><button className="open-button" aria-label={"Open " + project.name}><ArrowUpRight size={17} /></button></div>
              </article>;
            })}
            <button className="new-card"><span><Plus size={22} /></span><strong>Create a project</strong><small>Start with a clean canvas</small></button>
          </div>

          <div className="bottom-grid">
            <section className="feature-panel"><div className="feature-icon"><Sparkles size={18} /></div><div><span className="panel-kicker">THE NOVA WORKFLOW</span><h3>From first idea to native app.</h3><p>Design visually, connect behavior, then build a real Android application.</p></div><ArrowUpRight className="panel-arrow" size={18} /></section>
            <section className="system-panel"><div className="system-title"><span>BUILD SYSTEM</span><span className="system-state"><i /> FOUNDATION</span></div><div className="system-row"><Cloud size={17} /><span>Cloud build pipeline</span><b>Planned</b></div><div className="system-row"><Braces size={17} /><span>Kotlin generator</span><b>Planned</b></div></section>
          </div>
          <footer><span>NOVA STUDIO <b>0.1.0 · FOUNDATION</b></span><span>Designed for ideas without limits.</span></footer>
        </div>
      </section>
    </main>
  );
}

export default App;
