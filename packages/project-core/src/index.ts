export const PROJECT_SCHEMA_VERSION = 1 as const;
export type ProjectTarget = "android";
export interface NovaProject {
  schemaVersion: typeof PROJECT_SCHEMA_VERSION;
  id: string;
  name: string;
  target: ProjectTarget;
  app: { packageName: string; versionName: string; versionCode: number; minSdk: number; targetSdk: number };
  pages: NovaPage[];
  logicGraphs?: NovaLogicGraph[];
  functions?: NovaLogicFunction[];
  variables?: Record<string, string | number | boolean | null>;
  routeParams?: Record<string, string | number | boolean | null>;
  dataModels?: NovaDataModel[];
  apiDefinitions?: NovaApiDefinition[];
  aiProviders?: NovaAiProvider[];
  componentLibrary?: NovaLibraryComponent[];
  resources: NovaResource[];
  createdAt: string;
  updatedAt: string;
}
export interface NovaPage { id: string; name: string; route: string; components: NovaComponent[]; settings?: { backgroundColor?: string; contentPadding?: number; scrollable?: boolean } }
export interface NovaComponent { id: string; type: string; props: Record<string, unknown>; children?: NovaComponent[] }
/** A reusable component template saved in the project's component library. */
export interface NovaLibraryComponent { id: string; name: string; description?: string; component: NovaComponent; createdAt: string }
export type LogicNodeKind = "event" | "action" | "condition" | "variable" | "function" | "input" | "output";
export interface NovaLogicNode {
  id: string;
  kind: LogicNodeKind;
  type: string;
  label: string;
  position: { x: number; y: number };
  config: Record<string, unknown>;
}
export interface NovaLogicEdge {
  id: string;
  sourceNodeId: string;
  targetNodeId: string;
  sourcePort?: string;
  targetPort?: string;
}
export interface NovaLogicGraph {
  id: string;
  name: string;
  scope: "project" | "page" | "component";
  pageId?: string;
  componentId?: string;
  nodes: NovaLogicNode[];
  edges: NovaLogicEdge[];
}
export interface NovaLogicParameter { name: string; type: "string" | "number" | "boolean"; required?: boolean; defaultValue?: string | number | boolean }
export interface NovaLogicFunction { id: string; name: string; parameters: string[]; parameterSchema?: NovaLogicParameter[]; returnType?: "string" | "number" | "boolean" | "void"; graph: NovaLogicGraph }
export interface NovaResource { id: string; kind: "image" | "icon" | "font" | "file"; name: string; path: string }

// Data & Backend Studio model additions.
export type NovaDataFieldType = "string" | "number" | "boolean";
export interface NovaDataField { name: string; type: NovaDataFieldType; required?: boolean; defaultValue?: string | number | boolean }
export interface NovaDataRecord { id: string; fields: Record<string, string | number | boolean | null> }
export interface NovaDataCollection { id: string; name: string; records: NovaDataRecord[] }
export interface NovaDataModel { id: string; name: string; description?: string; collections: NovaDataCollection[] }
export type NovaApiMethod = "GET" | "POST" | "PUT" | "DELETE";
export interface NovaApiDefinition { id: string; name: string; method: NovaApiMethod; path: string; description?: string }
export type NovaAiProviderKind = "openai" | "anthropic" | "local";
export interface NovaAiProvider { id: string; name: string; kind: NovaAiProviderKind; model: string; endpoint?: string }
export interface ProjectEnvelope { format: "nova-studio-project"; formatVersion: 1; project: NovaProject; assets?: PortableProjectAsset[] }

const uuid = () => globalThis.crypto?.randomUUID?.() ?? `nova-${Date.now()}-${Math.random().toString(36).slice(2)}`;
export function createEmptyProject(name = "Untitled project"): NovaProject {
  const now = new Date().toISOString();
  return {
    schemaVersion: PROJECT_SCHEMA_VERSION, id: uuid(), name: name.trim() || "Untitled project", target: "android", variables: {},
    app: { packageName: "com.example.novaapp", versionName: "1.0.0", versionCode: 1, minSdk: 26, targetSdk: 35 },
    pages: [{ id: uuid(), name: "Home", route: "/", components: [] }], resources: [], createdAt: now, updatedAt: now
  };
}
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const validId = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0 && value.length <= 128;
const isPrimitiveStoreValue = (value: unknown): boolean => value === null || ["string", "number", "boolean"].includes(typeof value);

const validateDataModelsStore = (models: unknown[]): string[] => {
  const errors: string[] = [];
  const modelIds = new Set<string>();
  let collectionTotal = 0;
  models.forEach((model, modelIndex) => {
    const label = `Data model ${modelIndex + 1}`;
    if (!isRecord(model) || !validId(model.id) || typeof model.name !== "string" || !model.name.trim() || model.name.length > 120 || !Array.isArray(model.collections) || model.collections.length > 20) { errors.push(`${label} is invalid.`); return; }
    if (modelIds.has(model.id)) errors.push(`Duplicate data model ID: ${model.id}`); else modelIds.add(model.id);
    if (typeof model.description !== "undefined" && (typeof model.description !== "string" || model.description.length > 500)) errors.push(`${label} description is invalid.`);
    const collectionIds = new Set<string>();
    model.collections.forEach((collection, collectionIndex) => {
      const collectionLabel = `${label}, collection ${collectionIndex + 1}`;
      collectionTotal += 1;
      if (collectionTotal > 500) { errors.push("A project cannot contain more than 500 data model collections."); return; }
      if (!isRecord(collection) || !validId(collection.id) || typeof collection.name !== "string" || !collection.name.trim() || collection.name.length > 120 || !Array.isArray(collection.records) || collection.records.length > 200) { errors.push(`${collectionLabel} is invalid.`); return; }
      if (collectionIds.has(collection.id)) errors.push(`Duplicate data model collection ID: ${collection.id}`); else collectionIds.add(collection.id);
      const recordIds = new Set<string>();
      collection.records.forEach((record, recordIndex) => {
        const recordLabel = `${collectionLabel}, record ${recordIndex + 1}`;
        if (!isRecord(record) || !validId(record.id) || !isRecord(record.fields)) { errors.push(`${recordLabel} is invalid.`); return; }
        if (recordIds.has(record.id)) errors.push(`Duplicate data record ID: ${record.id}`); else recordIds.add(record.id);
        for (const [key, item] of Object.entries(record.fields)) {
          if (!key.trim() || key.length > 128) { errors.push(`${recordLabel} field names must contain 1–128 characters.`); continue; }
          if (!isPrimitiveStoreValue(item)) { errors.push(`${recordLabel} field "${key}" must be a primitive value.`); continue; }
        }
      });
    });
  });
  return errors;
};

const validateApiDefinitionsStore = (definitions: unknown[]): string[] => {
  const errors: string[] = [];
  const ids = new Set<string>();
  definitions.forEach((definition, index) => {
    const label = `API definition ${index + 1}`;
    if (!isRecord(definition) || !validId(definition.id) || typeof definition.name !== "string" || !definition.name.trim() || definition.name.length > 120 || !["GET", "POST", "PUT", "DELETE"].includes(String(definition.method)) || typeof definition.path !== "string" || !definition.path.trim() || !definition.path.startsWith("/") || definition.path.length > 512 || (definition.description !== undefined && (typeof definition.description !== "string" || definition.description.length > 500))) { errors.push(`${label} is invalid.`); return; }
    if (ids.has(definition.id)) errors.push(`Duplicate API definition ID: ${definition.id}`); else ids.add(definition.id);
  });
  return errors;
};

const validateAiProvidersStore = (providers: unknown[]): string[] => {
  const errors: string[] = [];
  const ids = new Set<string>();
  providers.forEach((provider, index) => {
    const label = `AI provider ${index + 1}`;
    if (!isRecord(provider) || !validId(provider.id) || typeof provider.name !== "string" || !provider.name.trim() || provider.name.length > 120 || !["openai", "anthropic", "local"].includes(String(provider.kind)) || typeof provider.model !== "string" || !provider.model.trim() || provider.model.length > 120 || (provider.endpoint !== undefined && (typeof provider.endpoint !== "string" || !provider.endpoint.trim() || provider.endpoint.length > 512))) { errors.push(`${label} is invalid.`); return; }
    if (ids.has(provider.id)) errors.push(`Duplicate AI provider ID: ${provider.id}`); else ids.add(provider.id);
  });
  return errors;
};

const validateComponentLibraryStore = (entries: unknown[], referencedAssetIds: Set<string>): string[] => {
  const errors: string[] = [];
  const ids = new Set<string>();
  const names = new Set<string>();
  let templateComponents = 0;
  entries.forEach((entry, index) => {
    const label = `Library component ${index + 1}`;
    if (!isRecord(entry) || !validId(entry.id) || typeof entry.name !== "string" || !entry.name.trim() || entry.name.length > 80 || !isRecord(entry.component)) { errors.push(`${label} is invalid.`); return; }
    if (ids.has(entry.id)) errors.push(`Duplicate library component ID: ${entry.id}`); else ids.add(entry.id);
    const nameKey = entry.name.trim().toLowerCase();
    if (names.has(nameKey)) errors.push(`Duplicate library component name: ${entry.name}`); else names.add(nameKey);
    if (entry.description !== undefined && (typeof entry.description !== "string" || entry.description.length > 300)) errors.push(`${label} description is invalid.`);
    if (typeof entry.createdAt !== "string" || Number.isNaN(Date.parse(entry.createdAt))) errors.push(`${label} timestamp is invalid.`);
    // Templates are cloned on insert, so their component IDs are independent of the
    // live page component IDs — but their structure and asset references must be sound.
    const walk = (items: unknown[], depth: number) => {
      if (depth > 64) { errors.push(`${label} nesting exceeds 64 levels.`); return; }
      items.forEach((component, componentIndex) => {
        templateComponents += 1;
        if (templateComponents > 2000) { if (templateComponents === 2001) errors.push("A project cannot store more than 2000 components in its library."); return; }
        const itemLabel = `${label}, component ${componentIndex + 1}`;
        if (!isRecord(component)) { errors.push(`${itemLabel} is invalid.`); return; }
        if (!validId(component.id)) errors.push(`${itemLabel} has no ID.`);
        if (typeof component.type !== "string" || !component.type.trim()) errors.push(`${itemLabel} needs a component type.`);
        if (!isRecord(component.props)) errors.push(`${itemLabel} properties must be an object.`);
        else if (component.props.assetId !== undefined) {
          if (typeof component.props.assetId !== "string" || !validId(component.props.assetId)) errors.push(`${itemLabel} has an invalid image asset reference.`);
          else referencedAssetIds.add(component.props.assetId);
        }
        if (component.children !== undefined) {
          if (!Array.isArray(component.children)) errors.push(`${itemLabel} children must be an array.`);
          else walk(component.children, depth + 1);
        }
      });
    };
    walk([entry.component], 0);
  });
  return errors;
};

export function validateProject(value: unknown): string[] {
  const errors: string[] = [];
  if (!isRecord(value)) return ["Project data must be an object."];
  if (value.schemaVersion !== PROJECT_SCHEMA_VERSION) errors.push("Unsupported project schema version.");
  if (!validId(value.id)) errors.push("Project ID is missing.");
  if (typeof value.name !== "string" || !value.name.trim() || value.name.length > 120) errors.push("Project name is required and must be 120 characters or fewer.");
  if (value.target !== "android") errors.push("Unsupported project target.");
  const app = value.app;
  if (!isRecord(app)) errors.push("Application settings are missing.");
  else {
    if (typeof app.packageName !== "string" || !/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/.test(app.packageName)) errors.push("Application ID must be a valid dotted Android package name.");
    if (typeof app.versionName !== "string" || !/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(app.versionName)) errors.push("Version name must use a valid numeric version such as 1.0.0.");
    if (!Number.isInteger(app.versionCode) || Number(app.versionCode) < 1) errors.push("Version code must be a positive integer.");
    if (!Number.isInteger(app.minSdk) || !Number.isInteger(app.targetSdk) || Number(app.minSdk) < 21 || Number(app.targetSdk) < Number(app.minSdk)) errors.push("Android SDK range is invalid.");
  }
  for (const [storeName, store] of [["Project variables", value.variables], ["Route parameters", value.routeParams]] as const) {
    if (store !== undefined) {
      if (!isRecord(store) || Object.keys(store).length > 1000) errors.push(`${storeName} must be an object containing no more than 1000 values.`);
      else for (const [name, item] of Object.entries(store)) {
        if (!name.trim() || name.length > 128) errors.push(`${storeName} names must contain 1–128 characters.`);
        if (item !== null && !["string", "number", "boolean"].includes(typeof item)) errors.push(`${storeName} "${name}" must be a primitive value.`);
        if (typeof item === "number" && !Number.isFinite(item)) errors.push(`${storeName} "${name}" must be a finite number.`);
      }
    }
  }
  const referencedAssetIds = new Set<string>();
  if (value.logicGraphs !== undefined) {
    if (!Array.isArray(value.logicGraphs) || value.logicGraphs.length > 500) errors.push("Logic graphs must be an array containing no more than 500 graphs.");
    else {
      const graphIds = new Set<string>();
      const pageIds = new Set(Array.isArray(value.pages) ? value.pages.filter(isRecord).map(page => page.id).filter((id): id is string => typeof id === "string") : []);
      const componentIds = new Set<string>();
      const collectComponentIds = (items: unknown[]) => items.forEach(item => {
        if (!isRecord(item)) return;
        if (typeof item.id === "string") componentIds.add(item.id);
        if (Array.isArray(item.children)) collectComponentIds(item.children);
      });
      if (Array.isArray(value.pages)) value.pages.forEach(page => { if (isRecord(page) && Array.isArray(page.components)) collectComponentIds(page.components); });
      value.logicGraphs.forEach((graph, graphIndex) => {
        const label = `Logic graph ${graphIndex + 1}`;
        if (!isRecord(graph) || !validId(graph.id) || typeof graph.name !== "string" || !graph.name.trim() || graph.name.length > 120 || !["project", "page", "component"].includes(String(graph.scope)) || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) {
          errors.push(`${label} is invalid.`); return;
        }
        if (graphIds.has(graph.id)) errors.push(`Duplicate logic graph ID: ${graph.id}`);
        else graphIds.add(graph.id);
        if (graph.scope === "page" && (typeof graph.pageId !== "string" || !pageIds.has(graph.pageId))) errors.push(`${label} references a missing page.`);
        if (graph.scope === "component" && (typeof graph.componentId !== "string" || !componentIds.has(graph.componentId))) errors.push(`${label} references a missing component.`);
        if (graph.nodes.length > 500) errors.push(`${label} exceeds 500 nodes.`);
        if (graph.edges.length > 1000) errors.push(`${label} exceeds 1000 connections.`);
        const nodeIds = new Set<string>();
        graph.nodes.forEach((node, nodeIndex) => {
          if (!isRecord(node) || !validId(node.id) || !["event", "action", "condition", "variable", "function", "input", "output"].includes(String(node.kind)) || typeof node.type !== "string" || !node.type.trim() || typeof node.label !== "string" || node.label.length > 120 || !isRecord(node.position) || !Number.isFinite(node.position.x) || !Number.isFinite(node.position.y) || Math.abs(Number(node.position.x)) > 100000 || Math.abs(Number(node.position.y)) > 100000 || !isRecord(node.config)) {
            errors.push(`${label}, node ${nodeIndex + 1} is invalid.`); return;
          }
          if (nodeIds.has(node.id)) errors.push(`${label} has duplicate node ID: ${node.id}`);
          else nodeIds.add(node.id);
        });
        const edgeIds = new Set<string>();
        const edgeKeys = new Set<string>();
        graph.edges.forEach((edge, edgeIndex) => {
          if (!isRecord(edge) || !validId(edge.id) || !validId(edge.sourceNodeId) || !validId(edge.targetNodeId)) {
            errors.push(`${label}, connection ${edgeIndex + 1} is invalid.`); return;
          }
          if (edgeIds.has(edge.id)) errors.push(`${label} has duplicate connection ID: ${edge.id}`);
          else edgeIds.add(edge.id);
          if (!nodeIds.has(edge.sourceNodeId) || !nodeIds.has(edge.targetNodeId)) errors.push(`${label} contains a connection to a missing node.`);
          if (edge.sourcePort !== undefined && (typeof edge.sourcePort !== "string" || edge.sourcePort.length > 80)) errors.push(`${label} has an invalid source port.`);
          if (edge.targetPort !== undefined && (typeof edge.targetPort !== "string" || edge.targetPort.length > 80)) errors.push(`${label} has an invalid target port.`);
          const edgeKey = JSON.stringify([edge.sourceNodeId, edge.targetNodeId, edge.sourcePort ?? "next", edge.targetPort ?? "input"]);
          if (edgeKeys.has(edgeKey)) errors.push(`${label} contains a duplicate connection between the same ports.`);
          else edgeKeys.add(edgeKey);
        });
      });
    }
  }
  if (value.functions !== undefined) {
    if (!Array.isArray(value.functions) || value.functions.length > 200) errors.push("Functions must be an array containing no more than 200 functions.");
    else {
      const functionIds = new Set<string>();
      const functionNames = new Set<string>();
      value.functions.forEach((item, index) => {
        if (!isRecord(item) || !validId(item.id) || typeof item.name !== "string" || !item.name.trim() || item.name.length > 80 || !Array.isArray(item.parameters) || item.parameters.length > 32 || !isRecord(item.graph) || !Array.isArray(item.graph.nodes) || !Array.isArray(item.graph.edges)) { errors.push(`Function ${index + 1} is invalid.`); return; }
        if (functionIds.has(item.id)) errors.push("Duplicate function ID: " + item.id); else functionIds.add(item.id);
        const normalizedName = item.name.trim().toLowerCase();
        if (functionNames.has(normalizedName)) errors.push("Duplicate function name: " + item.name); else functionNames.add(normalizedName);
        const parameterNames = new Set<string>();
        const declaredParameters: string[] = [];
        item.parameters.forEach(parameter => {
          if (typeof parameter !== "string" || !/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(parameter) || parameterNames.has(parameter)) errors.push("Function " + item.name + " has an invalid or duplicate parameter.");
          else { parameterNames.add(parameter); declaredParameters.push(parameter); }
        });
        if (item.returnType !== undefined && !["string", "number", "boolean", "void"].includes(String(item.returnType))) errors.push("Function " + item.name + " has an invalid return type.");
        if (item.parameterSchema !== undefined) {
          const rawParameterSchema: unknown = item.parameterSchema;
          if (!Array.isArray(rawParameterSchema) || rawParameterSchema.length > 32) errors.push("Function " + item.name + " has an invalid parameter schema.");
          else {
            const schemaNames = new Set<string>();
            const schemaParameters: NovaLogicParameter[] = [];
            const schemaList: unknown[] = rawParameterSchema;
            for (const parameter of schemaList) {
              if (!isRecord(parameter) || typeof parameter.name !== "string" || !/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(parameter.name) || schemaNames.has(parameter.name) || !["string", "number", "boolean"].includes(String(parameter.type)) || (parameter.required !== undefined && typeof parameter.required !== "boolean")) {
                errors.push("Function " + item.name + " has an invalid parameter definition.");
                continue;
              }
              schemaNames.add(parameter.name);
              if (parameter.defaultValue !== undefined && typeof parameter.defaultValue !== parameter.type) { errors.push("Function " + item.name + " has a default value with the wrong type for " + parameter.name + "."); continue; }
              schemaParameters.push(parameter as unknown as NovaLogicParameter);
            }
            if (schemaList.length && declaredParameters.some(name => !schemaNames.has(name))) errors.push("Function " + item.name + " parameter schema must define every parameter.");
            if (schemaParameters.some(parameter => !declaredParameters.includes(parameter.name))) errors.push("Function " + item.name + " parameter schema contains an undeclared parameter.");
          }
        }
        if (item.graph.scope !== "project" || item.graph.nodes.length > 500 || item.graph.edges.length > 1000) errors.push("Function " + item.name + " has an invalid graph scope or exceeds graph limits.");
        const nodeIds = new Set<string>();
        item.graph.nodes.forEach(node => {
          if (!isRecord(node) || !validId(node.id) || !["event", "action", "condition", "variable", "function", "input", "output"].includes(String(node.kind)) || typeof node.type !== "string" || !node.type.trim() || !isRecord(node.position) || !Number.isFinite(node.position.x) || !Number.isFinite(node.position.y) || !isRecord(node.config)) errors.push("Function " + item.name + " contains an invalid node.");
          else if (nodeIds.has(node.id)) errors.push("Function " + item.name + " contains duplicate node IDs."); else nodeIds.add(node.id);
        });
        item.graph.edges.forEach(edge => {
          if (!isRecord(edge) || !validId(edge.id) || !nodeIds.has(String(edge.sourceNodeId)) || !nodeIds.has(String(edge.targetNodeId))) errors.push("Function " + item.name + " contains an invalid connection.");
        });
      });
    }
  }
  if (value.dataModels !== undefined) {
    if (!Array.isArray(value.dataModels) || value.dataModels.length > 50) errors.push("Data models must be an array containing no more than 50 models.");
    else for (const message of validateDataModelsStore(value.dataModels)) errors.push(message);
  }
  if (value.apiDefinitions !== undefined) {
    if (!Array.isArray(value.apiDefinitions) || value.apiDefinitions.length > 200) errors.push("API definitions must be an array containing no more than 200 definitions.");
    else for (const message of validateApiDefinitionsStore(value.apiDefinitions)) errors.push(message);
  }
  if (value.aiProviders !== undefined) {
    if (!Array.isArray(value.aiProviders) || value.aiProviders.length > 50) errors.push("AI providers must be an array containing no more than 50 providers.");
    else for (const message of validateAiProvidersStore(value.aiProviders)) errors.push(message);
  }
  if (value.componentLibrary !== undefined) {
    if (!Array.isArray(value.componentLibrary) || value.componentLibrary.length > 100) errors.push("Component library must be an array containing no more than 100 saved components.");
    else for (const message of validateComponentLibraryStore(value.componentLibrary, referencedAssetIds)) errors.push(message);
  }
  if (!Array.isArray(value.pages) || value.pages.length === 0 || value.pages.length > 200) errors.push("A project must contain between 1 and 200 pages.");
  else {
    const pageIds = new Set<string>(); const routes = new Set<string>(); const componentIds = new Set<string>();
    let componentCount = 0;
    const validateComponents = (items: unknown[], pageLabel: string, parentLabel = "root", depth = 0) => {
      if (depth > 64) { errors.push(`${pageLabel} component nesting exceeds 64 levels.`); return; }
      items.forEach((component, componentIndex) => {
        componentCount += 1;
        if (componentCount > 5000) { if (componentCount === 5001) errors.push("A project cannot contain more than 5000 components."); return; }
        const label = `${pageLabel}, ${parentLabel}, component ${componentIndex + 1}`;
        if (!isRecord(component)) { errors.push(`${label} is invalid.`); return; }
        if (!validId(component.id)) errors.push(`${label} has no ID.`);
        else if (componentIds.has(component.id)) errors.push(`Duplicate component ID: ${component.id}`);
        else componentIds.add(component.id);
        if (typeof component.type !== "string" || !component.type.trim()) errors.push(`${label} needs a component type.`);
        if (!isRecord(component.props)) errors.push(`${label} properties must be an object.`);
        else if (component.props.assetId !== undefined) {
          if (typeof component.props.assetId !== "string" || !validId(component.props.assetId)) errors.push(`${label} has an invalid image asset reference.`);
          else referencedAssetIds.add(component.props.assetId);
        }
        if (component.children !== undefined) {
          if (!Array.isArray(component.children)) errors.push(`${label} children must be an array.`);
          else validateComponents(component.children, pageLabel, `nested in ${component.id}`, depth + 1);
        }
      });
    };
    value.pages.forEach((page, index) => {
      if (!isRecord(page)) { errors.push(`Page ${index + 1} is invalid.`); return; }
      if (!validId(page.id)) errors.push(`Page ${index + 1} has no ID.`);
      else if (pageIds.has(page.id)) errors.push(`Duplicate page ID: ${page.id}`);
      else pageIds.add(page.id);
      if (typeof page.name !== "string" || !page.name.trim() || page.name.length > 120) errors.push(`Page ${index + 1} needs a name of 120 characters or fewer.`);
      if (typeof page.route !== "string" || !page.route.startsWith("/") || page.route.length > 256 || /[?#\s]/.test(page.route)) errors.push(`Page ${index + 1} route must be a valid path beginning with / and contain no query, fragment or whitespace.`);
      else if (routes.has(page.route)) errors.push(`Duplicate page route: ${page.route}`);
      else routes.add(page.route);
      if (page.settings !== undefined && (!isRecord(page.settings) || (page.settings.backgroundColor !== undefined && (typeof page.settings.backgroundColor !== "string" || !/^#[0-9a-fA-F]{6}$/.test(page.settings.backgroundColor))) || (page.settings.contentPadding !== undefined && (!Number.isInteger(page.settings.contentPadding) || Number(page.settings.contentPadding) < 0 || Number(page.settings.contentPadding) > 48)) || (page.settings.scrollable !== undefined && typeof page.settings.scrollable !== "boolean"))) errors.push(`Page ${index + 1} settings are invalid.`);
      if (!Array.isArray(page.components)) errors.push(`Page ${index + 1} components must be an array.`);
      else validateComponents(page.components, `Page ${index + 1}`);
    });
  }
  if (!Array.isArray(value.resources) || value.resources.length > 1000) errors.push("Project resources must be an array containing no more than 1000 items.");
  else {
    const resourceIds = new Set<string>();
    value.resources.forEach((resource, index) => {
      if (!isRecord(resource) || !validId(resource.id) || typeof resource.name !== "string" || !resource.name.trim() || resource.name.length > 160 || typeof resource.path !== "string" || !resource.path.trim() || resource.path.length > 1024 || !["image","icon","font","file"].includes(String(resource.kind))) errors.push(`Resource ${index + 1} is invalid.`);
      else if (resourceIds.has(resource.id)) errors.push(`Duplicate resource ID: ${resource.id}`);
      else resourceIds.add(resource.id);
    });
    for (const assetId of referencedAssetIds) {
      const resource = value.resources.find(item => isRecord(item) && item.id === assetId);
      if (!resource || resource.kind !== "image") errors.push(`Component references missing image asset: ${assetId}`);
    }
  }
  if (typeof value.createdAt !== "string" || Number.isNaN(Date.parse(value.createdAt))) errors.push("Creation timestamp is invalid.");
  if (typeof value.updatedAt !== "string" || Number.isNaN(Date.parse(value.updatedAt))) errors.push("Update timestamp is invalid.");
  return errors;
}
export function serializeProject(project: NovaProject): string {
  const errors = validateProject(project);
  if (errors.length) throw new Error(errors.join("\n"));
  const envelope: ProjectEnvelope = { format: "nova-studio-project", formatVersion: 1, project };
  return JSON.stringify(envelope, null, 2);
}
export function parseProjectFile(raw: string): NovaProject {
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new Error("The selected file is not valid JSON."); }
  if (!isRecord(parsed) || parsed.format !== "nova-studio-project" || parsed.formatVersion !== 1 || !("project" in parsed)) throw new Error("This file is not a supported NOVA Studio project.");
  const errors = validateProject(parsed.project);
  if (errors.length) throw new Error(errors.join("\n"));
  return parsed.project as NovaProject;
}


export interface PortableProjectAsset {
  id: string;
  mimeType: string;
  dataBase64: string;
}
export interface ParsedProjectBundle {
  project: NovaProject;
  assets: PortableProjectAsset[];
}
const IMAGE_MIME_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif"]);
const isValidBase64 = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length > 0 &&
  value.length <= 20 * 1024 * 1024 &&
  /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value);

export function serializeProjectBundle(project: NovaProject, assets: PortableProjectAsset[] = []): string {
  const errors = validateProject(project);
  if (errors.length) throw new Error(errors.join("\n"));
  if (assets.length > 1000) throw new Error("A project bundle cannot contain more than 1000 image assets.");
  const seen = new Set<string>();
  let totalBase64Bytes = 0;
  for (const asset of assets) {
    if (!validId(asset.id) || seen.has(asset.id)) throw new Error("The project bundle contains an invalid or duplicate asset ID.");
    seen.add(asset.id);
    if (!IMAGE_MIME_TYPES.has(asset.mimeType)) throw new Error("The project bundle contains an unsupported image format.");
    if (!isValidBase64(asset.dataBase64)) throw new Error("An image asset in the project bundle is invalid or too large.");
    totalBase64Bytes += asset.dataBase64.length;
    if (totalBase64Bytes > 80 * 1024 * 1024) throw new Error("The combined image assets exceed the 80 MB portable bundle limit.");
    if (!project.resources.some(resource => resource.id === asset.id && resource.kind === "image")) throw new Error("The project bundle contains an image not referenced by its project.");
  }
  const missing = project.resources.filter(resource => resource.kind === "image" && !seen.has(resource.id));
  if (missing.length) throw new Error("Missing image files: " + missing.map(item => item.name).join(", ") + ". Re-add these images before exporting.");
  return JSON.stringify({ format: "nova-studio-project", formatVersion: 1, project, assets }, null, 2);
}

export function parseProjectBundle(raw: string): ParsedProjectBundle {
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new Error("The selected file is not valid JSON."); }
  if (!isRecord(parsed) || parsed.format !== "nova-studio-project" || parsed.formatVersion !== 1 || !("project" in parsed)) throw new Error("This file is not a supported NOVA Studio project.");
  const errors = validateProject(parsed.project);
  if (errors.length) throw new Error(errors.join("\n"));
  const project = parsed.project as NovaProject;
  const hasEmbeddedAssets = parsed.assets !== undefined;
  const rawAssets = hasEmbeddedAssets ? parsed.assets : [];
  if (!Array.isArray(rawAssets) || rawAssets.length > 1000) throw new Error("Project image assets must be an array containing no more than 1000 items.");
  const seen = new Set<string>();
  const assets: PortableProjectAsset[] = [];
  let totalBase64Bytes = 0;
  for (const item of rawAssets) {
    if (!isRecord(item) || !validId(item.id) || typeof item.mimeType !== "string" || !IMAGE_MIME_TYPES.has(item.mimeType) || !isValidBase64(item.dataBase64)) throw new Error("A bundled image asset is invalid or unsupported.");
    totalBase64Bytes += item.dataBase64.length;
    if (totalBase64Bytes > 80 * 1024 * 1024) throw new Error("The combined image assets exceed the 80 MB portable bundle limit.");
    if (seen.has(item.id)) throw new Error("Duplicate bundled asset ID: " + item.id);
    if (!project.resources.some(resource => resource.id === item.id && resource.kind === "image")) throw new Error("Unreferenced bundled image: " + item.id);
    seen.add(item.id);
    assets.push({ id: item.id, mimeType: item.mimeType, dataBase64: item.dataBase64 });
  }
  if (hasEmbeddedAssets) {
    const missing = project.resources.filter(resource => resource.kind === "image" && !seen.has(resource.id));
    if (missing.length) throw new Error("The project bundle is missing image files: " + missing.map(item => item.name).join(", ") + ".");
  }
  return { project, assets };
}


export type LogicRuntimeValue = string | number | boolean | null;
export interface LogicRuntimeInput {
  eventName: string;
  payload?: Record<string, LogicRuntimeValue>;
  variables?: Record<string, LogicRuntimeValue>;
  routeParams?: Record<string, LogicRuntimeValue>;
  maxSteps?: number;
  functions?: NovaLogicFunction[];
  callStack?: string[];
  maxFunctionDepth?: number;
  functionPath?: string[];
}
export type LogicRuntimeEffect =
  | { type: "show_message"; message: string; nodeId: string }
  | { type: "set_component_property"; componentId: string; property: string; value: LogicRuntimeValue; nodeId: string }
  | { type: "navigate"; pageId: string; params: Record<string, LogicRuntimeValue>; nodeId: string };
export interface LogicRuntimeDebugStep {
  step: number;
  nodeId: string;
  nodeLabel: string;
  nodeType: string;
  via: string;
  variables: Record<string, LogicRuntimeValue>;
  warningCount: number;
  functionPath: string[];
}
export interface LogicRuntimeResult {
  status: "completed" | "stopped" | "limit_reached";
  steps: number;
  variables: Record<string, LogicRuntimeValue>;
  effects: LogicRuntimeEffect[];
  trace: string[];
  debugSteps: LogicRuntimeDebugStep[];
  warnings: string[];
  returnValue?: LogicRuntimeValue;
}
const runtimeValue = (value: unknown, variables: Record<string, LogicRuntimeValue>, payload: Record<string, LogicRuntimeValue>, routeParams: Record<string, LogicRuntimeValue>): LogicRuntimeValue => {
  if (typeof value === "string" && value.startsWith("$var.")) return variables[value.slice(5)] ?? null;
  if (typeof value === "string" && value.startsWith("$event.")) return payload[value.slice(7)] ?? null;
  if (typeof value === "string" && value.startsWith("$route.")) return routeParams[value.slice(7)] ?? null;
  if (value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  return null;
};
const compareRuntimeValues = (left: LogicRuntimeValue, right: LogicRuntimeValue, operator: unknown): boolean => {
  switch (operator) {
    case "not_equals": return left !== right;
    case "greater_than": return typeof left === "number" && typeof right === "number" && left > right;
    case "less_than": return typeof left === "number" && typeof right === "number" && left < right;
    case "contains": return typeof left === "string" && typeof right === "string" && left.includes(right);
    case "truthy": return Boolean(left);
    case "equals":
    default: return left === right;
  }
};

/** Executes the supported, deterministic subset of a NOVA logic graph. No dynamic code is evaluated. */
export function runLogicGraph(graph: NovaLogicGraph, input: LogicRuntimeInput): LogicRuntimeResult {
  const variables: Record<string, LogicRuntimeValue> = { ...(input.variables ?? {}) };
  const effects: LogicRuntimeEffect[] = [];
  const trace: string[] = [];
  const debugSteps: LogicRuntimeDebugStep[] = [];
  const warnings: string[] = [];
  const byId = new Map(graph.nodes.map(node => [node.id, node]));
  const outgoing = new Map<string, NovaLogicEdge[]>();
  for (const edge of graph.edges) outgoing.set(edge.sourceNodeId, [...(outgoing.get(edge.sourceNodeId) ?? []), edge]);
  const starts = graph.nodes.filter(node => node.kind === "event" && (node.type === input.eventName || node.config.eventName === input.eventName));
  if (!starts.length) return { status: "stopped", steps: 0, variables, effects, trace, debugSteps, warnings: ["No event node matches this event."] };
  const queue = starts.map(node => ({ nodeId: node.id, via: "event" }));
  const maxSteps = Math.max(1, Math.min(10000, Math.floor(input.maxSteps ?? 1000)));
  let steps = 0;
  let status: LogicRuntimeResult["status"] = "completed";
  let returnValue: LogicRuntimeValue | undefined;
  while (queue.length) {
    if (steps >= maxSteps) { status = "limit_reached"; warnings.push("Execution stopped at the configured step limit."); break; }
    const current = queue.shift()!;
    const node = byId.get(current.nodeId);
    if (!node) { warnings.push("A connection points to a missing node."); continue; }
    steps += 1;
    const nodeStep = steps;
    trace.push(node.id);
    const warningCountBeforeNode = warnings.length;
    let allowedPorts: string[] | null = null;
    if (node.kind === "variable") {
      const name = typeof node.config.name === "string" ? node.config.name.trim() : "";
      if (node.type === "variable.set" && name) variables[name] = runtimeValue(node.config.value, variables, input.payload ?? {}, input.routeParams ?? {});
      else warnings.push("Variable node is not configured; use variable.set with a name.");
    } else if (node.kind === "condition") {
      const left = runtimeValue(node.config.left, variables, input.payload ?? {}, input.routeParams ?? {});
      const right = runtimeValue(node.config.right, variables, input.payload ?? {}, input.routeParams ?? {});
      const passed = compareRuntimeValues(left, right, node.config.operator);
      allowedPorts = [passed ? "true" : "false", passed ? "then" : "else"];
    } else if (node.kind === "action") {
      if (node.type === "action.show_message") {
        const message = runtimeValue(node.config.message, variables, input.payload ?? {}, input.routeParams ?? {});
        effects.push({ type: "show_message", message: message === null ? "" : String(message), nodeId: node.id });
      } else if (node.type === "action.set_variable") {
        const name = typeof node.config.name === "string" ? node.config.name.trim() : "";
        if (name) variables[name] = runtimeValue(node.config.value, variables, input.payload ?? {}, input.routeParams ?? {});
        else warnings.push("Set-variable action requires a variable name.");
      } else if (node.type === "action.set_component_property") {
        const componentId = typeof node.config.componentId === "string" ? node.config.componentId.trim() : "";
        const property = typeof node.config.property === "string" ? node.config.property.trim() : "";
        const allowedProperties = ["text", "value", "placeholder", "color", "background", "opacity", "fontSize"];
        if (!componentId) warnings.push("Set-component-property action requires a component ID.");
        else if (!allowedProperties.includes(property)) warnings.push("Unsupported component property: " + property);
        else effects.push({ type: "set_component_property", componentId, property, value: runtimeValue(node.config.value, variables, input.payload ?? {}, input.routeParams ?? {}), nodeId: node.id });
      } else if (node.type === "action.navigate") {
        const pageId = typeof node.config.pageId === "string" ? node.config.pageId.trim() : "";
        let rawParams: unknown = node.config.params;
        const params: Record<string, LogicRuntimeValue> = {};
        let paramsValid = true;
        if (typeof rawParams === "string") {
          try { rawParams = JSON.parse(rawParams); } catch { paramsValid = false; }
        }
        if (rawParams !== undefined && rawParams !== null && paramsValid) {
          if (typeof rawParams !== "object" || Array.isArray(rawParams)) paramsValid = false;
          else for (const [key, value] of Object.entries(rawParams as Record<string, unknown>)) {
            if (!key.trim() || key.length > 128 || (value !== null && !["string", "number", "boolean"].includes(typeof value))) { paramsValid = false; break; }
            params[key] = runtimeValue(value, variables, input.payload ?? {}, input.routeParams ?? {});
          }
        }
        if (!pageId) warnings.push("Navigate action requires a destination page.");
        else if (!paramsValid) warnings.push("Navigate action parameters must be an object of primitive values.");
        else effects.push({ type: "navigate", pageId, params, nodeId: node.id });
      } else if (node.type === "action.function_return") {
        returnValue = runtimeValue(node.config.value, variables, input.payload ?? {}, input.routeParams ?? {});
        queue.length = 0;
      } else if (node.type === "action.function_call") {
        const functionId = typeof node.config.functionId === "string" ? node.config.functionId : "";
        const target = (input.functions ?? []).find(item => item.id === functionId);
        if (!target) warnings.push("Function call references a missing function: " + functionId);
        else if ((input.callStack ?? []).includes(functionId)) warnings.push("Recursive function call blocked: " + target.name);
        else if ((input.callStack ?? []).length >= Math.min(16, Math.max(1, input.maxFunctionDepth ?? 8))) warnings.push("Function call depth limit reached.");
        else if (steps >= maxSteps) { status = "limit_reached"; warnings.push("Execution stopped before a nested function could start because the step budget is exhausted."); queue.length = 0; break; }
        else {
          let rawArgs: unknown = node.config.args ?? {};
          if (typeof rawArgs === "string") { try { rawArgs = JSON.parse(rawArgs); } catch { rawArgs = null; } }
          const args: Record<string, LogicRuntimeValue> = {};
          let validArgs = isRecord(rawArgs);
          if (validArgs && isRecord(rawArgs)) for (const [key, value] of Object.entries(rawArgs)) {
            if (!target.parameters.includes(key) || (value !== null && !["string", "number", "boolean"].includes(typeof value))) { validArgs = false; break; }
            args[key] = runtimeValue(value, variables, input.payload ?? {}, input.routeParams ?? {});
          }
          const definitions: NovaLogicParameter[] = target.parameterSchema
            ? target.parameterSchema
            : target.parameters.map(name => (name in args ? { name, type: typeof args[name] as "string" | "number" | "boolean", required: false } : { name, type: "string" as const, required: true }));
          for (const definition of definitions) {
            if (definition.name in args) {
              if (typeof args[definition.name] !== definition.type) validArgs = false;
            } else if (definition.defaultValue !== undefined) args[definition.name] = definition.defaultValue;
            else if (definition.required === true) { validArgs = false; warnings.push("Function " + target.name + " must provide every declared parameter: " + definition.name); }
          }
          if (!validArgs) warnings.push("Function call arguments are invalid: check required values and parameter types.");
          else {
            const nested = runLogicGraph(target.graph, { eventName: "function.invoke", payload: args, variables: {}, routeParams: input.routeParams ?? {}, maxSteps: Math.max(1, maxSteps - steps), functions: input.functions, callStack: [...(input.callStack ?? []), functionId], maxFunctionDepth: input.maxFunctionDepth, functionPath: [...(input.functionPath ?? []), functionId] });
            steps += nested.steps;
            effects.push(...nested.effects);
            warnings.push(...nested.warnings);
            trace.push(...nested.trace);
            debugSteps.push(...nested.debugSteps.map(step => ({ ...step, step: nodeStep + step.step })));
            if (nested.status === "limit_reached") status = "limit_reached";
            const declaredReturn = target.returnType;
            const hasReturn = nested.returnValue !== undefined;
            const returnMatches = !declaredReturn || (declaredReturn === "void" ? !hasReturn : hasReturn && typeof nested.returnValue === declaredReturn);
            if (!returnMatches) warnings.push("Function " + target.name + " returned a value that does not match its declared " + declaredReturn + " return type.");
            const resultName = typeof node.config.resultVariable === "string" ? node.config.resultVariable.trim() : "";
            if (returnMatches && declaredReturn !== "void" && resultName && hasReturn) variables[resultName] = nested.returnValue!;
            if (status === "limit_reached") { queue.length = 0; break; }
          }
        }
      } else warnings.push("Unsupported action: " + node.type);
    } else if (node.kind === "function") warnings.push("Custom function nodes are not executable yet: " + node.id);
    debugSteps.push({
      step: nodeStep,
      nodeId: node.id,
      nodeLabel: node.label || node.type,
      nodeType: node.type,
      via: current.via,
      variables: { ...variables },
      warningCount: warnings.length - warningCountBeforeNode,
      functionPath: [...(input.functionPath ?? [])]
    });
    const next = outgoing.get(node.id) ?? [];
    for (const edge of next) {
      const port = edge.sourcePort ?? "next";
      if (allowedPorts && !allowedPorts.includes(port)) continue;
      if (!allowedPorts && port !== "next" && port !== "output") continue;
      queue.push({ nodeId: edge.targetNodeId, via: port });
    }
  }
  debugSteps.sort((left, right) => left.step - right.step);
  return { status, steps, variables, effects, trace, debugSteps, warnings, ...(returnValue !== undefined ? { returnValue } : {}) };
}


export interface LogicExecutionSession {
  graph: NovaLogicGraph;
  input: LogicRuntimeInput;
  breakpointNodeIds: string[];
  maxSteps: number;
  stepBudget: number;
  paused: boolean;
  hitBreakpointId?: string;
  result: LogicRuntimeResult;
}
const executeSessionBudget = (session: LogicExecutionSession, budget: number): LogicExecutionSession => {
  const previousCount = session.result.debugSteps.length;
  const result = runLogicGraph(session.graph, { ...session.input, maxSteps: budget });
  const newlyExecuted = result.debugSteps.slice(previousCount);
  const hit = newlyExecuted.find(step => {
    if (!step.functionPath.length) return session.breakpointNodeIds.includes(step.nodeId);
    const ownerFunctionId = step.functionPath[step.functionPath.length - 1];
    return session.breakpointNodeIds.includes(`${step.functionPath.join("/") }:${step.nodeId}`) ||
      session.breakpointNodeIds.includes(`${ownerFunctionId}:${step.nodeId}`);
  });
  const hitKey = hit ? (hit.functionPath.length ? `${hit.functionPath.join("/") }:${hit.nodeId}` : hit.nodeId) : undefined;
  return {
    ...session,
    stepBudget: budget,
    result,
    paused: Boolean(hit),
    hitBreakpointId: hitKey
  };
};

/**
 * Replay-backed debugger session. Each step deterministically replays the graph
 * with a larger execution budget; externally it preserves step/continue semantics
 * without mutating the graph or exposing executable user code.
 */
export function createLogicExecutionSession(
  graph: NovaLogicGraph,
  input: LogicRuntimeInput,
  breakpointNodeIds: string[] = []
): LogicExecutionSession {
  const initial: LogicExecutionSession = {
    graph: structuredClone(graph),
    input: structuredClone({ ...input, maxSteps: undefined }),
    breakpointNodeIds: [...new Set(breakpointNodeIds)],
    maxSteps: Math.max(1, Math.min(10000, Math.floor(input.maxSteps ?? 1000))),
    stepBudget: 0,
    paused: false,
    result: { status: "stopped", steps: 0, variables: { ...(input.variables ?? {}) }, effects: [], trace: [], debugSteps: [], warnings: [] }
  };
  return initial;
}

export function stepLogicExecutionSession(session: LogicExecutionSession): LogicExecutionSession {
  if (session.paused || (session.stepBudget > 0 && (session.result.status === "completed" || session.result.status === "stopped")) || session.stepBudget >= session.maxSteps) return session;
  return executeSessionBudget(session, session.stepBudget + 1);
}

export function continueLogicExecutionSession(session: LogicExecutionSession): LogicExecutionSession {
  let current = session;
  if (current.paused) current = { ...current, paused: false, hitBreakpointId: undefined };
  const max = current.maxSteps;
  while (current.stepBudget < max && (current.stepBudget === 0 || (current.result.status !== "completed" && current.result.status !== "stopped"))) {
    const next = stepLogicExecutionSession(current);
    if (next === current) break;
    current = next;
    if (current.paused) break;
  }
  return current;
}

export function resetLogicExecutionSession(session: LogicExecutionSession): LogicExecutionSession {
  return createLogicExecutionSession(session.graph, { ...session.input, maxSteps: session.maxSteps }, session.breakpointNodeIds);
}
