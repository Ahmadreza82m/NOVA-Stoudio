import type { NovaDataFieldType, NovaProject } from "@nova/project-core";

/** Store limits mirrored from the project model so the editor blocks them before save. */
export const LIMITS = {
  models: 50,
  collectionsPerModel: 20,
  collectionsTotal: 500,
  recordsPerCollection: 200,
  apis: 200,
  providers: 50
} as const;

export const FIELD_TYPES: NovaDataFieldType[] = ["string", "number", "boolean"];

/**
 * Rebuild a primitive value after its declared field type changed.
 * A conversion that cannot be represented (blank text → number, "yes" → boolean)
 * keeps the original value so the type selector flips back to the real type
 * instead of silently writing NaN or a wrong boolean.
 */
export function coerceField(value: string | number | boolean | null, type: NovaDataFieldType): string | number | boolean | null {
  if (type === "number") {
    if (typeof value === "number") return value;
    if (value === null || (typeof value === "string" && value.trim() === "")) return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : value;
  }
  if (type === "boolean") {
    if (typeof value === "boolean") return value;
    if (value === "true") return true;
    if (value === "false") return false;
    return value;
  }
  return value === null ? "" : String(value);
}

/**
 * Parse free text entered for a numeric field. Blank becomes null; anything that
 * is not a finite number stays text, so no NaN ever reaches the project model.
 */
export function parseNumberInput(raw: string): string | number | null {
  if (raw.trim() === "") return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : raw;
}

/** Field names must be non-blank and at most 128 characters (project model rule). */
export function isFieldNameValid(key: string): boolean {
  return key.trim().length > 0 && key.length <= 128;
}

/**
 * Keep only the validation messages that belong to the Data & Backend stores,
 * so unrelated project problems do not appear in this studio's status panel.
 */
export function filterStoreIssues(messages: readonly string[]): string[] {
  return messages.filter(message => /data model|api definition|ai provider/i.test(message));
}
