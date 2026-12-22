import type { NovaComponent, NovaLibraryComponent } from "@nova/project-core";

/** Limits mirrored from the project model so the editor blocks them before save. */
export const LIBRARY_LIMITS = {
  entries: 100,
  nameLength: 80,
  descriptionLength: 300,
  templateComponents: 2000
} as const;

/** Container component types that can receive an inserted template as a child. */
export const CONTAINER_TYPES = new Set(["column", "row", "card", "screen"]);

/**
 * Copy a prop value deeply: templates and inserted instances must never share
 * nested objects, otherwise editing an instance would silently edit the saved
 * template too.
 */
function copyValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(copyValue);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) out[key] = copyValue(item);
    return out;
  }
  return value;
}

/**
 * Deep-clone a component tree, assigning a fresh ID to every node through
 * {@link makeId}. Props (including nested objects) and children are copied, so
 * the clone never shares mutable state with the template it came from.
 */
export function instantiateComponent(component: NovaComponent, makeId: () => string): NovaComponent {
  const clone: NovaComponent = { id: makeId(), type: component.type, props: copyValue(component.props) as Record<string, unknown> };
  if (Array.isArray(component.children)) clone.children = component.children.map(child => instantiateComponent(child, makeId));
  return clone;
}

/** Number of components in a template, including its root. */
export function countComponents(component: NovaComponent): number {
  if (!Array.isArray(component.children) || component.children.length === 0) return 1;
  return 1 + component.children.reduce((total, child) => total + countComponents(child), 0);
}

/** Nesting depth of a template: a leaf is depth 1. */
export function templateDepth(component: NovaComponent): number {
  if (!Array.isArray(component.children) || component.children.length === 0) return 1;
  return 1 + Math.max(...component.children.map(templateDepth));
}

/** Project-wide element budget shared with the palette: 5000 components. */
export const PROJECT_COMPONENT_LIMIT = 5000;
export const MAX_NESTING_DEPTH = 64;

/**
 * Why a template cannot be inserted, or null when it fits the project's
 * element budget and nesting rules. `parentDepth` is the depth of the selected
 * container (0 when inserting at the page root).
 */
export function insertionRejection(
  template: NovaComponent,
  existingCount: number,
  parentDepth: number | null
): string | null {
  const added = countComponents(template);
  if (existingCount + added > PROJECT_COMPONENT_LIMIT) return "This project has reached the 5000-element limit.";
  if (parentDepth !== null && parentDepth + templateDepth(template) > MAX_NESTING_DEPTH) return "The maximum component nesting depth is 64 levels.";
  return null;
}

/** Trim and bound a library entry name; returns "" when nothing usable remains. */
export function sanitizeLibraryName(raw: string): string {
  return raw.trim().slice(0, LIBRARY_LIMITS.nameLength);
}

/** Build a new library entry from a component tree. */
export function createLibraryEntry(
  name: string,
  component: NovaComponent,
  makeId: () => string,
  now: string,
  description?: string
): NovaLibraryComponent {
  const entry: NovaLibraryComponent = {
    id: makeId(),
    name: sanitizeLibraryName(name),
    component: instantiateComponent(component, makeId),
    createdAt: now
  };
  const cleanDescription = description?.trim().slice(0, LIBRARY_LIMITS.descriptionLength);
  if (cleanDescription) entry.description = cleanDescription;
  return entry;
}

/** Whether the library can accept another entry (limit and name rules). */
export function libraryRejection(library: readonly NovaLibraryComponent[] | undefined, rawName: string, component: NovaComponent | null): string | null {
  if (!component) return "Select a component to save.";
  const entries = library ?? [];
  if (entries.length >= LIBRARY_LIMITS.entries) return `The library can hold up to ${LIBRARY_LIMITS.entries} components.`;
  const name = sanitizeLibraryName(rawName);
  if (!name) return "Give the library component a name.";
  if (entries.some(entry => entry.name.trim().toLowerCase() === name.toLowerCase())) return "A library component with that name already exists.";
  if (countComponents(component) > LIBRARY_LIMITS.templateComponents) return "This component is too large to save.";
  return null;
}
