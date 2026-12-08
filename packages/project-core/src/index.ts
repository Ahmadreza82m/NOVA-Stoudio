export const PROJECT_SCHEMA_VERSION = 1 as const;
export type ProjectTarget = "android";
export interface NovaProject {
  schemaVersion: typeof PROJECT_SCHEMA_VERSION;
  id: string;
  name: string;
  target: ProjectTarget;
  app: { packageName: string; versionName: string; versionCode: number; minSdk: number; targetSdk: number };
  pages: NovaPage[];
  resources: NovaResource[];
  createdAt: string;
  updatedAt: string;
}
export interface NovaPage { id: string; name: string; route: string; components: NovaComponent[] }
export interface NovaComponent { id: string; type: string; props: Record<string, unknown>; children?: NovaComponent[] }
export interface NovaResource { id: string; kind: "image" | "icon" | "font" | "file"; name: string; path: string }
export interface ProjectEnvelope { format: "nova-studio-project"; formatVersion: 1; project: NovaProject }

const uuid = () => globalThis.crypto?.randomUUID?.() ?? `nova-${Date.now()}-${Math.random().toString(36).slice(2)}`;
export function createEmptyProject(name = "Untitled project"): NovaProject {
  const now = new Date().toISOString();
  return {
    schemaVersion: PROJECT_SCHEMA_VERSION, id: uuid(), name: name.trim() || "Untitled project", target: "android",
    app: { packageName: "com.example.novaapp", versionName: "1.0.0", versionCode: 1, minSdk: 26, targetSdk: 35 },
    pages: [{ id: uuid(), name: "Home", route: "/", components: [] }], resources: [], createdAt: now, updatedAt: now
  };
}
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const validId = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0 && value.length <= 128;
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
      if (typeof page.route !== "string" || !page.route.startsWith("/") || page.route.length > 256 || /[?#\\s]/.test(page.route)) errors.push(`Page ${index + 1} route must be a valid path beginning with / and contain no query, fragment or whitespace.`);
      else if (routes.has(page.route)) errors.push(`Duplicate page route: ${page.route}`);
      else routes.add(page.route);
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
