import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

async function toDataUrl(relativePath, aliases = {}) {
  const source = await readFile(new URL(relativePath, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 }
  });
  if (compiled.diagnostics?.some(item => item.category === ts.DiagnosticCategory.Error)) {
    throw new Error(`Could not transpile ${relativePath}`);
  }
  let output = compiled.outputText;
  for (const [specifier, replacement] of Object.entries(aliases)) {
    output = output.split(JSON.stringify(specifier)).join(JSON.stringify(replacement));
  }
  return "data:text/javascript;base64," + Buffer.from(output).toString("base64");
}

const coreUrl = await toDataUrl("../packages/project-core/src/index.ts");
const core = await import(coreUrl);
// The runtime module imports the workspace package by name, which a data: URL
// cannot resolve — rewrite that specifier to the compiled package itself.
const preview = await import(await toDataUrl("../apps/studio/src/lib/previewRuntime.ts", { "@nova/project-core": coreUrl }));

const eventNode = (id, type, config = {}) => ({ id, kind: "event", type, label: type, position: { x: 0, y: 0 }, config });
const actionNode = (id, type, config = {}) => ({ id, kind: "action", type, label: type, position: { x: 0, y: 0 }, config });
const variableNode = (id, config = {}) => ({ id, kind: "variable", type: "variable.set", label: "Set variable", position: { x: 0, y: 0 }, config });
const edge = (id, sourceNodeId, targetNodeId) => ({ id, sourceNodeId, targetNodeId });

function baseProject() {
  const project = core.createEmptyProject("Preview runtime");
  project.pages[0].id = "page-a";
  project.pages[0].name = "Home";
  project.pages.push({ id: "page-b", name: "Details", route: "/details", components: [{ id: "title-b", type: "text", props: { text: "Details" } }] });
  project.pages[0].components.push({ id: "btn-1", type: "button", props: { text: "Save" } });
  project.pages[0].components.push({ id: "col-1", type: "column", props: {}, children: [{ id: "deep-1", type: "text", props: { text: "Before" } }] });
  return project;
}

// 1. A click applies component property, variable and message effects to a copy.
{
  const project = baseProject();
  project.logicGraphs = [{
    id: "graph-a", name: "Click", scope: "page", pageId: "page-a",
    nodes: [
      eventNode("ev", "component.click"),
      actionNode("set-text", "action.set_component_property", { componentId: "btn-1", property: "text", value: "Clicked" }),
      actionNode("set-deep", "action.set_component_property", { componentId: "deep-1", property: "text", value: "After" }),
      actionNode("say", "action.show_message", { message: "Saved!" }),
      variableNode("taps", { name: "taps", value: 1 })
    ],
    edges: [edge("e1", "ev", "set-text"), edge("e2", "set-text", "set-deep"), edge("e3", "set-deep", "say"), edge("e4", "say", "taps")]
  }];
  const snapshot = JSON.stringify(project);
  const outcome = preview.runPreviewEvent(project, { pageId: "page-a", eventName: "component.click", payload: { componentId: "btn-1", text: "Save" } });

  assert.equal(outcome.status, "completed", "a simple click flow should complete");
  assert.equal(outcome.pageId, "page-a", "without navigation the screen stays put");
  assert.deepEqual(outcome.messages, ["Saved!"], "show_message effects become preview messages");
  assert.deepEqual(outcome.project.variables, { taps: 1 }, "variable effects are carried into the preview state");
  assert.equal(outcome.project.pages[0].components.find(item => item.id === "btn-1").props.text, "Clicked", "the clicked component property should be updated");
  assert.equal(outcome.project.pages[0].components.find(item => item.id === "col-1").children[0].props.text, "After", "nested components should be updated too");
  assert.equal(outcome.source, "component.click · Save", "the activity entry names the event and element");
  assert.equal(JSON.stringify(project), snapshot, "runPreviewEvent must not mutate the input project");
  assert.notEqual(outcome.project, project, "a new project object is returned when effects apply");
}

// 2. Navigation follows screen.open on the destination page, with route params.
{
  const project = baseProject();
  project.logicGraphs = [
    {
      id: "graph-a", name: "Open details", scope: "page", pageId: "page-a",
      nodes: [eventNode("ev", "component.click"), actionNode("go", "action.navigate", { pageId: "page-b", params: { id: "7" } })],
      edges: [edge("e1", "ev", "go")]
    },
    {
      id: "graph-b", name: "Details opened", scope: "page", pageId: "page-b",
      nodes: [
        eventNode("open", "screen.open"),
        variableNode("read", { name: "openedId", value: "$route.id" }),
        actionNode("say", "action.show_message", { message: "Welcome" })
      ],
      edges: [edge("b1", "open", "read"), edge("b2", "read", "say")]
    }
  ];
  const outcome = preview.runPreviewEvent(project, { pageId: "page-a", eventName: "component.click", payload: { componentId: "btn-1" } });
  assert.equal(outcome.pageId, "page-b", "navigation should move the preview to the destination page");
  assert.deepEqual(outcome.project.routeParams, { id: "7" }, "route parameters from the navigate action are applied");
  assert.equal(outcome.project.variables.openedId, "7", "the destination screen.open graph should read the route params");
  assert.deepEqual(outcome.messages, ["Welcome"], "the destination screen message is shown");
  assert.deepEqual(outcome.warnings, [], "a healthy flow reports no warnings");
}

// 3. A navigation loop is capped instead of hanging the preview.
{
  const project = baseProject();
  const loopGraph = (from, to) => ({
    id: `loop-${from}`, name: "Loop", scope: "page", pageId: from,
    nodes: [eventNode("open", "screen.open"), actionNode("go", "action.navigate", { pageId: to, params: {} })],
    edges: [edge("l1", "open", "go")]
  });
  project.logicGraphs = [loopGraph("page-a", "page-b"), loopGraph("page-b", "page-a")];
  const outcome = preview.runPreviewEvent(project, { pageId: "page-a", eventName: "screen.open", payload: {} });
  assert.equal(outcome.status, "limit_reached", "a page loop should end at the transition limit");
  assert.ok(outcome.warnings.some(message => message.includes(`Stopped after ${preview.MAX_TRANSITIONS} page transitions`)), "the loop should be reported to the user");
  assert.equal(preview.MAX_TRANSITIONS, 12, "the transition cap is the documented value");
}

// 4. Navigating to a page that does not exist is reported, not silently dropped.
{
  const project = baseProject();
  project.logicGraphs = [{
    id: "graph-a", name: "Bad navigation", scope: "page", pageId: "page-a",
    nodes: [eventNode("ev", "component.click"), actionNode("go", "action.navigate", { pageId: "page-missing", params: {} })],
    edges: [edge("e1", "ev", "go")]
  }];
  const outcome = preview.runPreviewEvent(project, { pageId: "page-a", eventName: "component.click", payload: {} });
  assert.equal(outcome.pageId, "page-a", "an invalid destination must not move the preview");
  assert.ok(outcome.warnings.some(message => message.includes("Navigation blocked")), "an invalid destination should be reported");
}

// 5. A screen without a graph explains why nothing happened.
{
  const project = baseProject();
  const outcome = preview.runPreviewEvent(project, { pageId: "page-a", eventName: "component.click", payload: {} });
  assert.ok(outcome.warnings.some(message => message.includes("No logic graph is wired to this screen")), "an unwired screen should say so");
  assert.equal(outcome.status, "stopped", "an unwired screen stops without running anything");
}

// 6. A graph without a matching event node surfaces the runtime warning.
{
  const project = baseProject();
  project.logicGraphs = [{
    id: "graph-a", name: "Other event", scope: "page", pageId: "page-a",
    nodes: [eventNode("ev", "component.change"), actionNode("say", "action.show_message", { message: "Hi" })],
    edges: [edge("e1", "ev", "say")]
  }];
  const outcome = preview.runPreviewEvent(project, { pageId: "page-a", eventName: "component.click", payload: {} });
  assert.ok(outcome.warnings.some(message => message.includes("No event node matches this event")), "unmatched events should be reported");
  assert.deepEqual(outcome.messages, [], "no message should be produced");
}

// 7. updateNested keeps identity when nothing matches, so the editor can skip no-op saves.
{
  const items = [{ id: "a", type: "text", props: {} }];
  assert.equal(preview.updateNested(items, "missing", item => ({ ...item, props: { ...item.props, text: "x" } })), items, "an unmatched update returns the same array");
  const changed = preview.updateNested(items, "a", item => ({ ...item, props: { ...item.props, text: "x" } }));
  assert.notEqual(changed, items, "a matched update returns a new array");
  assert.equal(items[0].props.text, undefined, "the original array is untouched");
}

console.log("NOVA Preview Runtime checks passed.");
