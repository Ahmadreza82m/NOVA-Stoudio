import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Check, Database, Plus, Trash2, X } from "lucide-react";
import {
  validateProject,
  type NovaApiDefinition,
  type NovaApiMethod,
  type NovaAiProvider,
  type NovaAiProviderKind,
  type NovaDataModel,
  type NovaDataFieldType,
  type NovaProject
} from "@nova/project-core";
import { projectRepository } from "./lib/projectRepository";
import { FIELD_TYPES, LIMITS, addFieldToRecord, coerceField, filterStoreIssues, parseNumberInput, renameFieldKey, writeFieldValue } from "./lib/dataStudioRules";

type Props = { project: NovaProject; theme: "light" | "dark"; onToggleTheme: () => void; onBack: () => void };
type Tab = "models" | "apis" | "ai";
type Notice = { kind: "ok" | "error"; text: string };

const uid = () => globalThis.crypto?.randomUUID?.() ?? `data-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const API_METHODS: NovaApiMethod[] = ["GET", "POST", "PUT", "DELETE"];
const AI_KINDS: NovaAiProviderKind[] = ["openai", "anthropic", "local"];

/** Field name input that commits on blur/Enter and reverts if the rename would collide. */
function FieldNameInput({ value, onCommit }: { value: string; onCommit: (next: string) => boolean }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => { setDraft(value); }, [value]);
  const commit = () => {
    if (draft === value) return;
    if (!onCommit(draft)) setDraft(value);
  };
  return <input aria-label="Field name" value={draft} maxLength={128}
    onChange={event => setDraft(event.target.value)}
    onBlur={commit}
    onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }}/>;
}

export default function DataStudio({ project: initialProject, theme, onToggleTheme, onBack }: Props) {
  const [project, setProject] = useState(initialProject);
  const [tab, setTab] = useState<Tab>("models");
  const [selectedModelId, setSelectedModelId] = useState<string | null>(initialProject.dataModels?.[0]?.id ?? null);
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(initialProject.dataModels?.[0]?.collections?.[0]?.id ?? null);
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);
  const [selectedApiId, setSelectedApiId] = useState<string | null>(initialProject.apiDefinitions?.[0]?.id ?? null);
  const [selectedProviderId, setSelectedProviderId] = useState<string | null>(initialProject.aiProviders?.[0]?.id ?? null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(true);
  const revisionRef = useRef(0);
  const noticeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    void projectRepository.get(initialProject.id)
      .then(latest => { if (active && latest) setProject(latest); })
      .catch(error => { if (active) showNotice("error", error instanceof Error ? error.message : "Could not load the latest project."); });
    return () => { active = false; };
  }, [initialProject.id]);

  function showNotice(kind: Notice["kind"], text: string) {
    setNotice({ kind, text });
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), 5000);
  }
  useEffect(() => () => { if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current); }, []);

  const models = project.dataModels ?? [];
  const apis = project.apiDefinitions ?? [];
  const providers = project.aiProviders ?? [];
  const selectedModel = models.find(item => item.id === selectedModelId) ?? null;
  const selectedCollection = selectedModel?.collections.find(item => item.id === selectedCollectionId) ?? null;
  const selectedRecord = selectedCollection?.records.find(item => item.id === selectedRecordId) ?? null;
  const selectedApi = apis.find(item => item.id === selectedApiId) ?? null;
  const selectedProvider = providers.find(item => item.id === selectedProviderId) ?? null;
  const collectionTotal = useMemo(() => models.reduce((sum, model) => sum + model.collections.length, 0), [models]);

  // The same rules the project model enforces, so problems surface before save or export.
  const storeIssues = useMemo(() => filterStoreIssues(validateProject(project)), [project]);

  function mutate(change: (current: NovaProject) => NovaProject) {
    setProject(current => change({ ...current, updatedAt: new Date().toISOString() }));
    revisionRef.current += 1;
    setSaved(false);
  }

  async function save(): Promise<boolean> {
    const errors = validateProject(project);
    if (errors.length) {
      showNotice("error", errors[0]);
      return false;
    }
    setSaving(true);
    try {
      const revision = revisionRef.current;
      await projectRepository.save({ ...project, updatedAt: new Date().toISOString() });
      if (revisionRef.current === revision) setSaved(true);
      showNotice("ok", "Data & backend settings saved on this device.");
      return true;
    } catch (error) {
      showNotice("error", error instanceof Error ? error.message : "Could not save this project.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  // Single-flight autosave, matching the rest of the studio.
  useEffect(() => {
    if (saved) return;
    const timer = window.setTimeout(() => { void save(); }, 700);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, saved]);

  function updateModel(modelId: string, change: (model: NovaDataModel) => NovaDataModel) {
    mutate(current => ({ ...current, dataModels: (current.dataModels ?? []).map(item => item.id === modelId ? change(item) : item) }));
  }

  function addModel() {
    if (models.length >= LIMITS.models) { showNotice("error", `A project can hold up to ${LIMITS.models} data models.`); return; }
    const model: NovaDataModel = { id: uid(), name: `Model ${models.length + 1}`, collections: [] };
    mutate(current => ({ ...current, dataModels: [...(current.dataModels ?? []), model] }));
    setSelectedModelId(model.id);
    setSelectedCollectionId(null);
    setSelectedRecordId(null);
  }
  function removeModel(modelId: string) {
    mutate(current => ({ ...current, dataModels: (current.dataModels ?? []).filter(item => item.id !== modelId) }));
    if (selectedModelId === modelId) { setSelectedModelId(null); setSelectedCollectionId(null); setSelectedRecordId(null); }
  }
  function addCollection(model: NovaDataModel) {
    if (model.collections.length >= LIMITS.collectionsPerModel) { showNotice("error", `A model can hold up to ${LIMITS.collectionsPerModel} collections.`); return; }
    if (collectionTotal >= LIMITS.collectionsTotal) { showNotice("error", `A project can hold up to ${LIMITS.collectionsTotal} collections.`); return; }
    const collection = { id: uid(), name: `collection_${model.collections.length + 1}`, records: [] };
    updateModel(model.id, current => ({ ...current, collections: [...current.collections, collection] }));
    setSelectedCollectionId(collection.id);
    setSelectedRecordId(null);
  }
  function removeCollection(model: NovaDataModel, collectionId: string) {
    updateModel(model.id, current => ({ ...current, collections: current.collections.filter(item => item.id !== collectionId) }));
    if (selectedCollectionId === collectionId) { setSelectedCollectionId(null); setSelectedRecordId(null); }
  }
  type Collection = NovaDataModel["collections"][number];
  function updateCollection(model: NovaDataModel, collectionId: string, change: (collection: Collection) => Collection) {
    updateModel(model.id, current => ({ ...current, collections: current.collections.map(item => item.id === collectionId ? change(item) : item) }));
  }
  function addRecord(model: NovaDataModel, collectionId: string) {
    const collection = model.collections.find(item => item.id === collectionId);
    if (!collection) return;
    if (collection.records.length >= LIMITS.recordsPerCollection) { showNotice("error", `A collection can hold up to ${LIMITS.recordsPerCollection} records.`); return; }
    const record = { id: uid(), fields: {} };
    updateCollection(model, collectionId, current => ({ ...current, records: [...current.records, record] }));
    setSelectedRecordId(record.id);
  }
  function removeRecord(model: NovaDataModel, collectionId: string, recordId: string) {
    updateCollection(model, collectionId, current => ({ ...current, records: current.records.filter(item => item.id !== recordId) }));
    if (selectedRecordId === recordId) setSelectedRecordId(null);
  }
  function setFieldValue(model: NovaDataModel, collectionId: string, recordId: string, key: string, value: string | number | boolean | null) {
    updateCollection(model, collectionId, current => ({
      ...current,
      records: current.records.map(record => {
        if (record.id !== recordId) return record;
        // A write that still carries a stale key (e.g. during a rename) is dropped
        // instead of creating a field the user never added.
        const fields = writeFieldValue(record.fields, key, value);
        return fields ? { ...record, fields } : record;
      })
    }));
  }
  function renameField(model: NovaDataModel, collectionId: string, recordId: string, oldKey: string, newKey: string): boolean {
    // Decide from the state this event was rendered with; setState updaters may run
    // later, so the result must not be read back from them.
    const record = model.collections.find(item => item.id === collectionId)?.records.find(item => item.id === recordId);
    if (!record) return false;
    const fields = renameFieldKey(record.fields, oldKey, newKey);
    if (!fields) return false;
    if (fields === record.fields) return true;
    updateCollection(model, collectionId, current => ({
      ...current,
      records: current.records.map(item => {
        if (item.id !== recordId) return item;
        const next = renameFieldKey(item.fields, oldKey, newKey);
        return next ? { ...item, fields: next } : item;
      })
    }));
    return true;
  }
  function removeField(model: NovaDataModel, collectionId: string, recordId: string, key: string) {
    updateCollection(model, collectionId, current => ({
      ...current,
      records: current.records.map(record => {
        if (record.id !== recordId) return record;
        const fields: Record<string, string | number | boolean | null> = {};
        for (const [fieldKey, value] of Object.entries(record.fields)) if (fieldKey !== key) fields[fieldKey] = value;
        return { ...record, fields };
      })
    }));
  }
  function addField(model: NovaDataModel, collectionId: string, recordId: string) {
    updateCollection(model, collectionId, current => ({
      ...current,
      records: current.records.map(record => {
        if (record.id !== recordId) return record;
        return { ...record, fields: addFieldToRecord(record.fields).fields };
      })
    }));
  }

  function addApi() {
    if (apis.length >= LIMITS.apis) { showNotice("error", `A project can hold up to ${LIMITS.apis} API definitions.`); return; }
    const definition: NovaApiDefinition = { id: uid(), name: `Endpoint ${apis.length + 1}`, method: "GET", path: "/api/resource" };
    mutate(current => ({ ...current, apiDefinitions: [...(current.apiDefinitions ?? []), definition] }));
    setSelectedApiId(definition.id);
  }
  function updateApi(definitionId: string, change: (definition: NovaApiDefinition) => NovaApiDefinition) {
    mutate(current => ({ ...current, apiDefinitions: (current.apiDefinitions ?? []).map(item => item.id === definitionId ? change(item) : item) }));
  }
  function removeApi(definitionId: string) {
    mutate(current => ({ ...current, apiDefinitions: (current.apiDefinitions ?? []).filter(item => item.id !== definitionId) }));
    if (selectedApiId === definitionId) setSelectedApiId(null);
  }
  function addProvider() {
    if (providers.length >= LIMITS.providers) { showNotice("error", `A project can hold up to ${LIMITS.providers} AI providers.`); return; }
    const provider: NovaAiProvider = { id: uid(), name: `Provider ${providers.length + 1}`, kind: "openai", model: "" };
    mutate(current => ({ ...current, aiProviders: [...(current.aiProviders ?? []), provider] }));
    setSelectedProviderId(provider.id);
  }
  function updateProvider(providerId: string, change: (provider: NovaAiProvider) => NovaAiProvider) {
    mutate(current => ({ ...current, aiProviders: (current.aiProviders ?? []).map(item => item.id === providerId ? change(item) : item) }));
  }
  function removeProvider(providerId: string) {
    mutate(current => ({ ...current, aiProviders: (current.aiProviders ?? []).filter(item => item.id !== providerId) }));
    if (selectedProviderId === providerId) setSelectedProviderId(null);
  }

  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: "models", label: "Data models", count: models.length },
    { id: "apis", label: "API", count: apis.length },
    { id: "ai", label: "AI providers", count: providers.length }
  ];

  return <main className="editor-shell logic-shell">
    <header className="editor-topbar">
      <button className="editor-back" onClick={onBack} aria-label="Back to design editor"><ArrowLeft size={18}/></button>
      <div className="editor-project-title"><span className="editor-brand">NOVA <b>STUDIO</b></span><i/><strong>{project.name}</strong></div>
      <div className="editor-actions">
        <button className="logic-open-button" onClick={() => void save()} disabled={saving}><Check size={14}/> {saving ? "Saving…" : "Save"}</button>
        <button className="history-button theme-toggle" onClick={onToggleTheme} aria-label="Toggle theme">{theme === "dark" ? "☀" : "☾"}</button>
        <span className={saved ? "save-state" : "save-state unsaved"} role="status">{saved ? <Check size={13}/> : <span className="unsaved-dot"/>}{saving ? "Saving…" : saved ? "Saved" : "Unsaved"}</span>
      </div>
    </header>

    <div className="editor-heading">
      <div>
        <span className="editor-kicker">DATA &amp; BACKEND STUDIO</span>
        <h1>Data, APIs and AI</h1>
        <p>Define the records, endpoints and providers your app is built on. Everything here is stored in the project and emitted into the generated Kotlin project.</p>
      </div>
      <div className="device-chip"><Database size={15}/> {collectionTotal} collections · {apis.length} endpoints · {providers.length} providers</div>
    </div>

    <div className="logic-toolbar">
      <div className="data-tabs" role="tablist" aria-label="Data and backend sections">
        {tabs.map(item => <button key={item.id} role="tab" aria-selected={tab === item.id} className={tab === item.id ? "data-tab active" : "data-tab"} onClick={() => setTab(item.id)}>{item.label} <span>{item.count}</span></button>)}
      </div>
      <div className="data-toolbar-actions">
        {tab === "models" && <button className="logic-run-button" onClick={addModel} disabled={models.length >= LIMITS.models}><Plus size={14}/> New model</button>}
        {tab === "apis" && <button className="logic-run-button" onClick={addApi} disabled={apis.length >= LIMITS.apis}><Plus size={14}/> New endpoint</button>}
        {tab === "ai" && <button className="logic-run-button" onClick={addProvider} disabled={providers.length >= LIMITS.providers}><Plus size={14}/> New provider</button>}
      </div>
    </div>

    <div className="logic-workspace data-workspace">
      <aside className="logic-library">
        <span className="editor-kicker">{tab === "models" ? "MODELS" : tab === "apis" ? "ENDPOINTS" : "PROVIDERS"}</span>
        <h3>{tab === "models" ? "Data models" : tab === "apis" ? "API definitions" : "AI providers"}</h3>

        {tab === "models" && <>
          {models.map(model => <div className="logic-function-row" key={model.id}>
            <button onClick={() => { setSelectedModelId(model.id); setSelectedCollectionId(model.collections[0]?.id ?? null); setSelectedRecordId(null); }}><span className="data-row-copy"><b>{model.name}</b><small>{model.collections.length} collections</small></span></button>
            <button aria-label={`Delete ${model.name}`} onClick={() => removeModel(model.id)}><Trash2 size={13}/></button>
          </div>)}
          {!models.length && <div className="logic-library-note">No data models yet. Create one to start defining records.</div>}
          <div className="logic-library-note">Up to {LIMITS.models} models · {LIMITS.collectionsPerModel} collections per model · {LIMITS.recordsPerCollection} records per collection.</div>
        </>}

        {tab === "apis" && <>
          {apis.map(definition => <div className="logic-function-row" key={definition.id}>
            <button onClick={() => setSelectedApiId(definition.id)}><span className="data-row-copy"><b>{definition.name}</b><small>{definition.method} {definition.path}</small></span></button>
            <button aria-label={`Delete ${definition.name}`} onClick={() => removeApi(definition.id)}><Trash2 size={13}/></button>
          </div>)}
          {!apis.length && <div className="logic-library-note">No API definitions yet. Create an endpoint to describe your backend.</div>}
          <div className="logic-library-note">Up to {LIMITS.apis} endpoints. Paths must start with “/”.</div>
        </>}

        {tab === "ai" && <>
          {providers.map(provider => <div className="logic-function-row" key={provider.id}>
            <button onClick={() => setSelectedProviderId(provider.id)}><span className="data-row-copy"><b>{provider.name}</b><small>{provider.kind} · {provider.model || "no model set"}</small></span></button>
            <button aria-label={`Delete ${provider.name}`} onClick={() => removeProvider(provider.id)}><Trash2 size={13}/></button>
          </div>)}
          {!providers.length && <div className="logic-library-note">No AI providers yet. Add one to configure model access.</div>}
          <div className="logic-library-note">Up to {LIMITS.providers} providers. API keys are never stored in the project file.</div>
        </>}
      </aside>

      <section className="logic-canvas-wrap data-editor">
        {tab === "models" && !selectedModel && <div className="data-empty"><Database size={26}/><b>Select or create a data model</b><span>Models hold collections, and collections hold records with typed fields.</span></div>}
        {tab === "models" && selectedModel && <div className="data-panel">
          <div className="data-panel-head"><span className="editor-kicker">MODEL</span><h3>{selectedModel.name}</h3></div>
          <div className="data-field-grid">
            <label>Model name<input value={selectedModel.name} maxLength={120} onChange={event => updateModel(selectedModel.id, current => ({ ...current, name: event.target.value }))}/></label>
            <label>Description<textarea rows={2} maxLength={500} value={selectedModel.description ?? ""} placeholder="What does this model describe?" onChange={event => updateModel(selectedModel.id, current => ({ ...current, description: event.target.value || undefined }))}/></label>
          </div>

          <div className="data-section">
            <div className="data-section-head"><span className="editor-kicker">COLLECTIONS</span><button className="data-mini-button" onClick={() => addCollection(selectedModel)} disabled={selectedModel.collections.length >= LIMITS.collectionsPerModel || collectionTotal >= LIMITS.collectionsTotal}><Plus size={13}/> Add collection</button></div>
            <div className="data-collection-strip">
              {selectedModel.collections.map(collection => <button key={collection.id} className={collection.id === selectedCollectionId ? "data-chip active" : "data-chip"} onClick={() => { setSelectedCollectionId(collection.id); setSelectedRecordId(null); }}>{collection.name}<span>{collection.records.length}</span></button>)}
              {!selectedModel.collections.length && <span className="logic-library-note">No collections in this model yet.</span>}
            </div>
          </div>

          {selectedCollection && <div className="data-section">
            <div className="data-section-head">
              <span className="editor-kicker">COLLECTION · {selectedCollection.name}</span>
              <div className="data-mini-group">
                <button className="data-mini-button" onClick={() => addRecord(selectedModel, selectedCollection.id)} disabled={selectedCollection.records.length >= LIMITS.recordsPerCollection}><Plus size={13}/> Add record</button>
                <button className="data-mini-button danger" onClick={() => removeCollection(selectedModel, selectedCollection.id)}><Trash2 size={13}/> Delete</button>
              </div>
            </div>
            <label className="data-inline-label">Collection name<input value={selectedCollection.name} maxLength={120} onChange={event => updateCollection(selectedModel, selectedCollection.id, current => ({ ...current, name: event.target.value }))}/></label>

            <div className="data-record-list">
              {selectedCollection.records.map((record, index) => <article key={record.id} className={record.id === selectedRecordId ? "data-record selected" : "data-record"}>
                <button className="data-record-head" onClick={() => setSelectedRecordId(record.id)}>
                  <b>Record {index + 1}</b>
                  <small>{Object.keys(record.fields).length} fields</small>
                </button>
                <button className="data-record-delete" aria-label={`Delete record ${index + 1}`} onClick={() => removeRecord(selectedModel, selectedCollection.id, record.id)}><Trash2 size={13}/></button>
              </article>)}
              {!selectedCollection.records.length && <div className="logic-library-note">No records yet. Add one to start storing data.</div>}
            </div>
          </div>}

          {selectedCollection && selectedRecord && <div className="data-section">
            <div className="data-section-head">
              <span className="editor-kicker">FIELDS</span>
              <button className="data-mini-button" onClick={() => addField(selectedModel, selectedCollection.id, selectedRecord.id)}><Plus size={13}/> Add field</button>
            </div>
            <div className="data-field-table">
              <div className="data-field-row data-field-head"><span>Name</span><span>Type</span><span>Value</span><span/></div>
              {Object.entries(selectedRecord.fields).map(([key, value]) => {
                const type: NovaDataFieldType = typeof value === "number" ? "number" : typeof value === "boolean" ? "boolean" : "string";
                return <div className="data-field-row" key={key}>
                  <FieldNameInput value={key} onCommit={next => renameField(selectedModel, selectedCollection.id, selectedRecord.id, key, next)}/>
                  <select aria-label={`Type of ${key}`} value={type} onChange={event => setFieldValue(selectedModel, selectedCollection.id, selectedRecord.id, key, coerceField(value, event.target.value as NovaDataFieldType))}>
                    {FIELD_TYPES.map(item => <option key={item} value={item}>{item}</option>)}
                  </select>
                  {type === "boolean"
                    ? <select aria-label={`Value of ${key}`} value={value === null ? "" : String(value)} onChange={event => setFieldValue(selectedModel, selectedCollection.id, selectedRecord.id, key, event.target.value === "" ? null : event.target.value === "true")}>
                        <option value="">null</option><option value="true">true</option><option value="false">false</option>
                      </select>
                    : <input aria-label={`Value of ${key}`} type={type === "number" ? "number" : "text"} value={value === null ? "" : String(value)} onChange={event => {
                        const raw = event.target.value;
                        if (type === "number") setFieldValue(selectedModel, selectedCollection.id, selectedRecord.id, key, parseNumberInput(raw));
                        else setFieldValue(selectedModel, selectedCollection.id, selectedRecord.id, key, raw);
                      }}/>}
                  <button className="data-record-delete" aria-label={`Delete field ${key}`} onClick={() => removeField(selectedModel, selectedCollection.id, selectedRecord.id, key)}><X size={13}/></button>
                </div>;
              })}
              {!Object.keys(selectedRecord.fields).length && <div className="logic-library-note">This record has no fields yet.</div>}
            </div>
          </div>}
        </div>}

        {tab === "apis" && !selectedApi && <div className="data-empty"><Database size={26}/><b>Select or create an endpoint</b><span>Each definition records the method and path your app calls.</span></div>}
        {tab === "apis" && selectedApi && <div className="data-panel">
          <div className="data-panel-head"><span className="editor-kicker">ENDPOINT</span><h3>{selectedApi.name}</h3><button className="data-mini-button danger" onClick={() => removeApi(selectedApi.id)}><Trash2 size={13}/> Delete</button></div>
          <div className="data-field-grid">
            <label>Name<input value={selectedApi.name} maxLength={120} onChange={event => updateApi(selectedApi.id, current => ({ ...current, name: event.target.value }))}/></label>
            <label>Method<select value={selectedApi.method} onChange={event => updateApi(selectedApi.id, current => ({ ...current, method: event.target.value as NovaApiMethod }))}>{API_METHODS.map(method => <option key={method} value={method}>{method}</option>)}</select></label>
            <label>Path<input value={selectedApi.path} maxLength={512} placeholder="/api/users" onChange={event => updateApi(selectedApi.id, current => ({ ...current, path: event.target.value }))}/></label>
            <label>Description<textarea rows={2} maxLength={500} value={selectedApi.description ?? ""} placeholder="What does this endpoint return?" onChange={event => updateApi(selectedApi.id, current => ({ ...current, description: event.target.value || undefined }))}/></label>
          </div>
          {!selectedApi.path.startsWith("/") && <p className="data-inline-warning">Paths must start with “/”.</p>}
          <div className="data-preview"><span className="editor-kicker">GENERATED KOTLIN</span><code>{selectedApi.method} {selectedApi.path || "/…"}</code></div>
        </div>}

        {tab === "ai" && !selectedProvider && <div className="data-empty"><Database size={26}/><b>Select or create an AI provider</b><span>Providers describe which model your app talks to. Secrets stay outside the project file.</span></div>}
        {tab === "ai" && selectedProvider && <div className="data-panel">
          <div className="data-panel-head"><span className="editor-kicker">PROVIDER</span><h3>{selectedProvider.name}</h3><button className="data-mini-button danger" onClick={() => removeProvider(selectedProvider.id)}><Trash2 size={13}/> Delete</button></div>
          <div className="data-field-grid">
            <label>Name<input value={selectedProvider.name} maxLength={120} onChange={event => updateProvider(selectedProvider.id, current => ({ ...current, name: event.target.value }))}/></label>
            <label>Kind<select value={selectedProvider.kind} onChange={event => updateProvider(selectedProvider.id, current => ({ ...current, kind: event.target.value as NovaAiProviderKind }))}>{AI_KINDS.map(kind => <option key={kind} value={kind}>{kind}</option>)}</select></label>
            <label>Model<input value={selectedProvider.model} maxLength={120} placeholder="gpt-4o" onChange={event => updateProvider(selectedProvider.id, current => ({ ...current, model: event.target.value }))}/></label>
            <label>Endpoint (optional)<input value={selectedProvider.endpoint ?? ""} maxLength={512} placeholder="https://api.example.com/v1" onChange={event => updateProvider(selectedProvider.id, current => ({ ...current, endpoint: event.target.value || undefined }))}/></label>
          </div>
          {!selectedProvider.model.trim() && <p className="data-inline-warning">A model name is required.</p>}
          <div className="data-preview"><span className="editor-kicker">GENERATED KOTLIN</span><code>NovaAiProvider("{selectedProvider.kind}", "{selectedProvider.model || "model"}"{selectedProvider.endpoint ? ", endpoint set" : ""})</code></div>
        </div>}
      </section>

      <aside className="logic-inspector">
        <span className="editor-kicker">STATUS</span>
        <h3>Store overview</h3>
        <div className="logic-stat"><b>{models.length}</b><span>Data models</span></div>
        <div className="logic-stat"><b>{collectionTotal}</b><span>Collections</span></div>
        <div className="logic-stat"><b>{apis.length}</b><span>API definitions</span></div>
        <div className="logic-stat"><b>{providers.length}</b><span>AI providers</span></div>
        <div className={storeIssues.length ? "logic-validation invalid" : "logic-validation"}>
          <span>{storeIssues.length ? <X size={14}/> : <Check size={14}/>} {storeIssues.length ? "Stores need attention" : "Stores valid"}</span>
          {storeIssues.map((issue, index) => <small key={index}>{issue}</small>)}
        </div>
        <p className="logic-inspector-copy">Changes save to this device automatically and are included in project export, import and native code generation.</p>
      </aside>
    </div>

    {notice && <div className="editor-toast" role={notice.kind === "error" ? "alert" : "status"} aria-live={notice.kind === "error" ? "assertive" : "polite"}>
      {notice.kind === "error" ? <X size={15}/> : <Check size={15}/>}
      <span>{notice.text}</span>
      <button onClick={() => setNotice(null)} aria-label="Dismiss notification">×</button>
    </div>}
  </main>;
}
