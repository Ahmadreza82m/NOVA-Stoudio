import type { NovaAiProvider, NovaComponent, NovaProject } from "@nova/project-core";
import { LIBRARY_LIMITS, MAX_NESTING_DEPTH } from "./componentLibrary";

/** Component types the AI Studio may insert — the same set the palette offers. */
export const AI_COMPONENT_TYPES = ["text", "button", "input", "card", "column", "row", "image", "spacer"] as const;

/** Budgets so a generated payload can never blow up the editor. */
export const AI_GENERATION_LIMITS = {
  components: 500,
  depth: MAX_NESTING_DEPTH,
  promptLength: 8000
} as const;

export interface AiRequestPlan {
  url: string;
  method: "POST";
  headers: Record<string, string>;
  body: string;
}

export interface AiChatMessage { role: "system" | "user" | "assistant"; content: string }

export interface AiRequestOptions {
  apiKey: string;
  messages: AiChatMessage[];
  temperature?: number;
  maxTokens?: number;
}

/**
 * Build the HTTP request for a configured provider. OpenAI and local providers
 * use the OpenAI-compatible chat-completions shape; Anthropic uses its own
 * messages shape and headers. Nothing is sent here — the caller performs fetch.
 */
export function buildAiRequest(provider: NovaAiProvider, options: AiRequestOptions): AiRequestPlan {
  const model = provider.model.trim();
  const temperature = typeof options.temperature === "number" ? options.temperature : 0.4;
  const maxTokens = typeof options.maxTokens === "number" ? options.maxTokens : 1600;
  if (provider.kind === "anthropic") {
    const system = options.messages.filter(message => message.role === "system").map(message => message.content).join("\n\n");
    const conversation = options.messages.filter(message => message.role !== "system");
    const headers: Record<string, string> = { "content-type": "application/json", "anthropic-version": "2023-06-01" };
    if (options.apiKey.trim()) headers["x-api-key"] = options.apiKey.trim();
    return {
      url: provider.endpoint?.trim() || "https://api.anthropic.com/v1/messages",
      method: "POST",
      headers,
      body: JSON.stringify({ model, max_tokens: maxTokens, temperature, system, messages: conversation })
    };
  }
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (options.apiKey.trim()) headers.authorization = `Bearer ${options.apiKey.trim()}`;
  const fallback = provider.kind === "openai" ? "https://api.openai.com/v1/chat/completions" : "";
  return {
    url: provider.endpoint?.trim() || fallback,
    method: "POST",
    headers,
    body: JSON.stringify({ model, temperature, max_tokens: maxTokens, messages: options.messages })
  };
}

/** A local provider without an endpoint cannot be called; fail before fetch. */
export function requestRejection(provider: NovaAiProvider | undefined, apiKey: string, prompt: string): string | null {
  if (!provider) return "Choose an AI provider first.";
  if (!provider.model.trim()) return "This provider has no model configured.";
  if (provider.kind !== "openai" && provider.kind !== "anthropic" && !provider.endpoint?.trim()) return "This provider needs an endpoint URL (openai-compatible or local).";
  if (provider.kind !== "local" && !apiKey.trim()) return "Enter an API key for this provider.";
  if (!prompt.trim()) return "Describe what you want to build.";
  if (prompt.trim().length > AI_GENERATION_LIMITS.promptLength) return `Keep the request under ${AI_GENERATION_LIMITS.promptLength} characters.`;
  return null;
}

/** The system prompt that teaches the model the NOVA component schema. */
export function buildSystemPrompt(): string {
  return [
    "You are the NOVA Studio component generator for an Android app builder.",
    "Reply with a single JSON object and nothing else — no prose, no code fences.",
    'Shape: {"components":[{"type":"text|button|input|card|column|row|image|spacer","props":{...},"children":[...]}]}',
    "Allowed props: text, value, placeholder, color, background, fontSize, weight, padding, radius, gap, align, width, widthMode, height, childAlign, justify, onClickEvent, onChangeEvent, accessibilityLabel.",
    `Allowed types are exactly: ${AI_COMPONENT_TYPES.join(", ")}. Nest containers (card, column, row) and keep depth under ${AI_GENERATION_LIMITS.depth}.`,
    `Return at most ${AI_GENERATION_LIMITS.components} components.`
  ].join("\n");
}

/** The user prompt: current project context plus the designer's request. */
export function buildUserPrompt(project: NovaProject, pageName: string, request: string): string {
  const pages = project.pages.map(page => page.name).join(", ") || "none";
  const hasLogic = (project.logicGraphs?.length ?? 0) > 0;
  return [
    `Project: ${project.name}`,
    `Screens: ${pages}`,
    `Target screen: ${pageName || project.pages[0]?.name || "Home"}`,
    `Logic graphs defined: ${hasLogic ? "yes" : "no"}`,
    "",
    "Designer request:",
    request.trim()
  ].join("\n");
}

export interface ParsedGeneration {
  components: NovaComponent[];
  warnings: string[];
}

/**
 * Pull the JSON object out of a model reply (fences and leading prose are
 * common), then normalise it: unknown types are skipped, malformed props are
 * replaced with `{}`, every node gets a fresh ID, and depth/count budgets hold.
 * Returns a warning list instead of throwing so the UI can show what changed.
 */
export function parseGeneration(reply: string, makeId: () => string): ParsedGeneration | { error: string } {
  const raw = extractJson(reply);
  if (typeof raw === "string") return { error: raw };
  const list = Array.isArray(raw) ? raw : Array.isArray((raw as Record<string, unknown>).components) ? (raw as Record<string, unknown>).components as unknown[] : null;
  if (!list) return { error: "The reply did not contain a components array." };
  const warnings: string[] = [];
  const components: NovaComponent[] = [];
  let total = 0;
  const walk = (items: unknown[], depth: number, into: NovaComponent[]): void => {
    if (depth > AI_GENERATION_LIMITS.depth) { warnings.push(`Dropped content deeper than ${AI_GENERATION_LIMITS.depth} levels.`); return; }
    items.forEach((item, index) => {
      if (total >= AI_GENERATION_LIMITS.components) { if (total === AI_GENERATION_LIMITS.components) { warnings.push(`Only the first ${AI_GENERATION_LIMITS.components} components were kept.`); total += 1; } return; }
      if (!item || typeof item !== "object" || Array.isArray(item)) { warnings.push(`Skipped item ${index + 1}: not an object.`); return; }
      const node = item as Record<string, unknown>;
      const type = typeof node.type === "string" ? node.type.trim() : "";
      if (!(AI_COMPONENT_TYPES as readonly string[]).includes(type)) { warnings.push(`Skipped unknown component type “${type || "?"}”.`); return; }
      total += 1;
      const props = node.props && typeof node.props === "object" && !Array.isArray(node.props) ? { ...(node.props as Record<string, unknown>) } : {};
      if (node.props !== undefined && (typeof node.props !== "object" || Array.isArray(node.props))) warnings.push(`Component ${total}: properties were not an object, replaced with an empty set.`);
      const clone: NovaComponent = { id: makeId(), type, props };
      into.push(clone);
      if (Array.isArray(node.children) && node.children.length) {
        clone.children = [];
        walk(node.children, depth + 1, clone.children);
        if (!clone.children.length) delete clone.children;
      }
    });
  };
  walk(list, 1, components);
  if (!components.length && !warnings.length) return { error: "The reply contained no usable components." };
  return { components, warnings };
}

/** Extract and parse the first balanced JSON object in a model reply. */
export function extractJson(reply: string): Record<string, unknown> | unknown[] | string {
  const text = String(reply ?? "").trim();
  if (!text) return "The provider returned an empty reply.";
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.search(/[[{]/);
  if (start < 0) return "The reply contained no JSON.";
  const opener = candidate[start];
  const closer = opener === "{" ? "}" : "]";
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < candidate.length; index += 1) {
    const char = candidate[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === opener) depth += 1;
    else if (char === closer) {
      depth -= 1;
      if (depth === 0) {
        try {
          const parsed = JSON.parse(candidate.slice(start, index + 1));
          if (parsed && typeof parsed === "object") return parsed as Record<string, unknown>;
          return "The JSON in the reply was not an object.";
        } catch { return "The reply contained malformed JSON."; }
      }
    }
  }
  return "The reply's JSON was cut off before it closed.";
}

/** Honest, user-facing explanation of a failed provider call. */
export function describeAiFailure(status: number | null, bodyText: string): string {
  if (status === null) return "The provider could not be reached. Check the endpoint URL and your network connection.";
  if (status === 401 || status === 403) return "The provider rejected the API key (401/403). Check the key and try again.";
  if (status === 404) return "The provider endpoint returned 404. Check the endpoint URL in Data Studio.";
  if (status === 429) return "The provider rate-limited the request (429). Wait a moment and retry.";
  if (status >= 500) return `The provider failed with status ${status}. Try again later.`;
  const snippet = bodyText.trim().slice(0, 240);
  return `The provider returned status ${status}${snippet ? `: ${snippet}` : "."}`;
}

/** Pull the assistant text out of a chat-completions or Anthropic response. */
export function readAssistantReply(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;
  const choices = record.choices;
  if (Array.isArray(choices) && choices.length && choices[0] && typeof choices[0] === "object") {
    const message = (choices[0] as Record<string, unknown>).message;
    if (message && typeof message === "object") {
      const content = (message as Record<string, unknown>).content;
      if (typeof content === "string") return content;
    }
  }
  const content = record.content;
  if (Array.isArray(content)) {
    const text = content.map(block => block && typeof block === "object" && typeof (block as Record<string, unknown>).text === "string" ? (block as Record<string, unknown>).text : "").join("");
    if (text) return text;
  }
  if (typeof content === "string") return content;
  return null;
}

/** How many components a generated payload would add, for the result header. */
export function countGenerated(components: readonly NovaComponent[]): number {
  return components.reduce((total, item) => total + 1 + (item.children?.length ? countGenerated(item.children) : 0), 0);
}

/** Single-insert budget, shared with the component library (2000 nodes). */
export const LIBRARY_TEMPLATE_LIMIT = LIBRARY_LIMITS.templateComponents;

/** Guard used before inserting: mirrors the editor's element budget. */
export function insertionPlanRejection(existingCount: number, added: number): string | null {
  if (existingCount + added > 5000) return "This project has reached the 5000-element limit.";
  if (added > LIBRARY_TEMPLATE_LIMIT) return "The generated result is too large to insert at once.";
  return null;
}
