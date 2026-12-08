export const PROJECT_SCHEMA_VERSION = 1 as const;

export type ProjectTarget = "android";

export interface NovaProject {
  schemaVersion: typeof PROJECT_SCHEMA_VERSION;
  id: string;
  name: string;
  target: ProjectTarget;
  app: {
    packageName: string;
    versionName: string;
    versionCode: number;
    minSdk: number;
    targetSdk: number;
  };
  pages: NovaPage[];
  resources: NovaResource[];
  createdAt: string;
  updatedAt: string;
}

export interface NovaPage {
  id: string;
  name: string;
  route: string;
  components: NovaComponent[];
}

export interface NovaComponent {
  id: string;
  type: string;
  props: Record<string, unknown>;
  children?: NovaComponent[];
}

export interface NovaResource {
  id: string;
  kind: "image" | "icon" | "font" | "file";
  name: string;
  path: string;
}

export function createEmptyProject(name = "Untitled project"): NovaProject {
  const now = new Date().toISOString();
  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    id: crypto.randomUUID(),
    name,
    target: "android",
    app: {
      packageName: "com.example.novaapp",
      versionName: "1.0.0",
      versionCode: 1,
      minSdk: 26,
      targetSdk: 35
    },
    pages: [{ id: crypto.randomUUID(), name: "Home", route: "/", components: [] }],
    resources: [],
    createdAt: now,
    updatedAt: now
  };
}

export function validateProject(project: NovaProject): string[] {
  const errors: string[] = [];
  if (project.schemaVersion !== PROJECT_SCHEMA_VERSION) errors.push("Unsupported project schema version.");
  if (!/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/.test(project.app.packageName)) {
    errors.push("Application ID must be a valid dotted Android package name.");
  }
  if (!project.pages.length) errors.push("A project must contain at least one page.");
  const ids = new Set<string>();
  for (const page of project.pages) {
    if (ids.has(page.id)) errors.push("Duplicate page ID: " + page.id);
    ids.add(page.id);
  }
  return errors;
}
