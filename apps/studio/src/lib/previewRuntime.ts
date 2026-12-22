import { runLogicGraph } from "@nova/project-core";
import type { LogicRuntimeInput, LogicRuntimeResult, NovaComponent, NovaProject } from "@nova/project-core";

/** Safety valve: a navigation cycle stops after this many page transitions. */
export const MAX_TRANSITIONS = 12;

/** Return `items` with the component `id` replaced by `change(...)`, deeply. */
export function updateNested(items: NovaComponent[], id: string, change: (item: NovaComponent) => NovaComponent): NovaComponent[] {
  let changed = false;
  const next = items.map(item => {
    if (item.id === id) { changed = true; return change(item); }
    if (item.children?.length) {
      const children = updateNested(item.children, id, change);
      if (children !== item.children) { changed = true; return { ...item, children }; }
    }
    return item;
  });
  return changed ? next : items;
}

export interface PreviewEventInput {
  pageId: string;
  eventName: string;
  payload: Record<string, unknown>;
}

export interface PreviewEventOutcome {
  /** The project after every applied effect (props, variables, route params). */
  project: NovaProject;
  /** The screen the runtime ended on, which may differ after navigation. */
  pageId: string;
  messages: string[];
  warnings: string[];
  status: LogicRuntimeResult["status"];
  /** Human readable source of the event, e.g. `component.click · Save`. */
  source: string;
}

/**
 * Run one user interaction through the project's page logic graph exactly like
 * the design editor does: apply `set_component_property`, `show_message` and
 * `navigate` effects, follow `screen.open` on the destination page, and stop on
 * a loop or a failed run. Pure — the caller owns the resulting project state.
 */
export function runPreviewEvent(project: NovaProject, input: PreviewEventInput): PreviewEventOutcome {
  const pageOf = (pageId: string) => project.pages.find(page => page.id === pageId);
  const graphFor = (pageId: string) => project.logicGraphs?.find(graph => graph.scope === "page" && graph.pageId === pageId);
  const messages: string[] = [];
  const warnings: string[] = [];
  let working = project;
  let pageId = input.pageId;
  if (!pageOf(pageId)) warnings.push("Screen not found in this project, so the event was ignored.");
  let transitions = 0;
  const source = `${input.eventName}${typeof input.payload.text === "string" && input.payload.text ? ` · ${input.payload.text}` : ""}`;
  let result = runLogicGraph(graphFor(pageId) ?? emptyGraph(), runtimeInput(pageId, input.eventName, input.payload, working));
  let status: LogicRuntimeResult["status"] = "completed";
  if (!graphFor(pageId)) warnings.push("No logic graph is wired to this screen, so the event did nothing.");
  warnings.push(...result.warnings);
  while (true) {
    const componentUpdates = result.effects.filter(effect => effect.type === "set_component_property");
    const navigation = result.effects.filter(effect => effect.type === "navigate").slice(-1)[0];
    const destination = navigation ? pageOf(navigation.pageId) : undefined;
    if (navigation && !destination) warnings.push("Navigation blocked: destination page does not exist in this project.");
    const variables = { ...result.variables };
    const routeParams = navigation && destination ? { ...navigation.params } : working.routeParams ?? {};
    const variablesChanged = JSON.stringify(working.variables ?? {}) !== JSON.stringify(variables);
    const routeParamsChanged = JSON.stringify(working.routeParams ?? {}) !== JSON.stringify(routeParams);
    if (componentUpdates.length || variablesChanged || routeParamsChanged) {
      working = {
        ...working,
        variables,
        routeParams,
        pages: working.pages.map(page => page.id === pageId ? {
          ...page,
          components: componentUpdates.reduce((items, effect) => effect.type === "set_component_property" ? updateNested(items, effect.componentId, item => ({ ...item, props: { ...item.props, [effect.property]: effect.value } })) : items, page.components)
        } : page),
        updatedAt: new Date().toISOString()
      };
    }
    result.effects.filter(effect => effect.type === "show_message").forEach(effect => { if (effect.type === "show_message") messages.push(effect.message); });
    // Effects of this run are applied above; only then decide whether to follow a navigation.
    status = result.status;
    if (result.status !== "completed") break;
    if (!navigation || !destination) break;
    pageId = destination.id;
    transitions += 1;
    if (transitions >= MAX_TRANSITIONS) { warnings.push(`Stopped after ${MAX_TRANSITIONS} page transitions to avoid a loop.`); status = "limit_reached"; break; }
    // The destination screen's own `screen.open` graph runs next iteration.
    result = runLogicGraph(graphFor(pageId) ?? emptyGraph(), runtimeInput(pageId, "screen.open", {}, working));
    warnings.push(...result.warnings);
  }
  return { project: working, pageId, messages, warnings, status, source };
}

function runtimeInput(pageId: string, eventName: string, payload: Record<string, unknown>, project: NovaProject): LogicRuntimeInput {
  return { eventName, payload: { ...payload, pageId }, variables: project.variables ?? {}, routeParams: project.routeParams ?? {} };
}

function emptyGraph() {
  return { id: "preview-empty-graph", name: "Preview", scope: "project" as const, nodes: [], edges: [] };
}
