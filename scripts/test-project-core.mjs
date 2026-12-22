import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("../packages/project-core/src/index.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 }
});
if (compiled.diagnostics?.some(item => item.category === ts.DiagnosticCategory.Error)) {
  throw new Error("Project core test bootstrap could not transpile the TypeScript source.");
}
const moduleUrl = "data:text/javascript;base64," + Buffer.from(compiled.outputText).toString("base64");
const core = await import(moduleUrl);

const project = core.createEmptyProject("Core verification");
assert.deepEqual(core.validateProject(project), [], "new projects should pass validation");

const projectWithSharedVariables = structuredClone(project);
projectWithSharedVariables.variables = { sessionCount: 3, isSignedIn: true, displayName: "NOVA" };
assert.deepEqual(core.validateProject(projectWithSharedVariables), [], "projects should accept primitive shared variables");
const invalidSharedVariables = structuredClone(project);
invalidSharedVariables.variables = { invalid: { nested: true } };
assert.ok(core.validateProject(invalidSharedVariables).some(message => message.includes("must be a primitive value")), "nested objects should be rejected as shared variable values");
assert.deepEqual(core.parseProjectFile(core.serializeProject(projectWithSharedVariables)).variables, projectWithSharedVariables.variables, "shared variables should survive project export and import");

const serialized = core.serializeProject(project);
assert.deepEqual(core.parseProjectFile(serialized), project, "project envelope should round-trip");

const invalidPackage = structuredClone(project);
invalidPackage.app.packageName = "not a package";
assert.ok(core.validateProject(invalidPackage).some(message => message.includes("Application ID")), "invalid package names should be rejected");

const duplicateRoute = structuredClone(project);
duplicateRoute.pages.push({ ...structuredClone(project.pages[0]), id: "another-page", name: "Second" });
assert.ok(core.validateProject(duplicateRoute).some(message => message.includes("Duplicate page route")), "duplicate routes should be rejected");

const duplicateNestedId = structuredClone(project);
duplicateNestedId.pages[0].components = [
  { id: "same-id", type: "column", props: {}, children: [{ id: "same-id", type: "text", props: {} }] }
];
assert.ok(core.validateProject(duplicateNestedId).some(message => message.includes("Duplicate component ID")), "duplicate nested component IDs should be rejected");

const missingImage = structuredClone(project);
missingImage.pages[0].components = [{ id: "image-1", type: "image", props: { assetId: "missing-asset" } }];
assert.ok(core.validateProject(missingImage).some(message => message.includes("missing image asset")), "dangling image references should be rejected");

const imageProject = structuredClone(project);
imageProject.resources.push({ id: "asset-1", kind: "image", name: "sample.png", path: "indexeddb://assets/asset-1" });
imageProject.pages[0].components = [{ id: "image-1", type: "image", props: { assetId: "asset-1" } }];
const bundle = core.serializeProjectBundle(imageProject, [{ id: "asset-1", mimeType: "image/png", dataBase64: "aGVsbG8=" }]);
const parsedBundle = core.parseProjectBundle(bundle);
assert.deepEqual(parsedBundle.project, imageProject, "portable project metadata should round-trip");
assert.deepEqual(parsedBundle.assets, [{ id: "asset-1", mimeType: "image/png", dataBase64: "aGVsbG8=" }], "embedded assets should round-trip");

assert.throws(() => core.serializeProjectBundle(imageProject, []), /Missing image files/, "exports must not silently omit referenced image files");
assert.throws(() => core.serializeProjectBundle(imageProject, [
  { id: "asset-1", mimeType: "image/png", dataBase64: "aGVsbG8=" },
  { id: "asset-1", mimeType: "image/png", dataBase64: "aGVsbG8=" }
]), /duplicate asset ID/i, "duplicate embedded asset IDs should be rejected");


const invalidRoute = structuredClone(project);
invalidRoute.pages[0].route = "/home?mode=preview";
assert.ok(core.validateProject(invalidRoute).some(message => message.includes("valid path")), "routes containing query strings should be rejected");

const invalidSettings = structuredClone(project);
invalidSettings.pages[0].settings = { contentPadding: 49 };
assert.ok(core.validateProject(invalidSettings).some(message => message.includes("settings are invalid")), "out-of-range page settings should be rejected");

const duplicateResources = structuredClone(project);
duplicateResources.resources = [
  { id: "resource-1", kind: "file", name: "one.bin", path: "one.bin" },
  { id: "resource-1", kind: "file", name: "two.bin", path: "two.bin" }
];
assert.ok(core.validateProject(duplicateResources).some(message => message.includes("Duplicate resource ID")), "duplicate resource IDs should be rejected");

assert.throws(() => core.serializeProjectBundle(imageProject, [
  { id: "asset-1", mimeType: "image/svg+xml", dataBase64: "aGVsbG8=" }
]), /unsupported image format/i, "unsupported asset MIME types should be rejected");
assert.throws(() => core.serializeProjectBundle(imageProject, [
  { id: "asset-1", mimeType: "image/png", dataBase64: "not base64!" }
]), /invalid or too large/i, "malformed base64 payloads should be rejected");
assert.throws(() => core.parseProjectBundle(JSON.stringify({
  format: "nova-studio-project", formatVersion: 1, project: imageProject,
  assets: [{ id: "unknown-asset", mimeType: "image/png", dataBase64: "aGVsbG8=" }]
})), /Unreferenced bundled image/i, "unreferenced embedded assets should be rejected");

const legacyEnvelope = JSON.stringify({ format: "nova-studio-project", formatVersion: 1, project });
assert.deepEqual(core.parseProjectBundle(legacyEnvelope).assets, [], "legacy bundles without an assets field should remain importable");


const duplicatePageId = structuredClone(project);
duplicatePageId.pages.push({ ...structuredClone(project.pages[0]), name: "Second", route: "/second" });
assert.ok(core.validateProject(duplicatePageId).some(message => message.includes("Duplicate page ID")), "duplicate page IDs should be rejected");

const tooManyPages = structuredClone(project);
tooManyPages.pages = Array.from({ length: 201 }, (_, index) => ({
  id: `page-${index}`, name: `Page ${index}`, route: index === 0 ? "/" : `/page-${index}`, components: []
}));
assert.ok(core.validateProject(tooManyPages).some(message => message.includes("between 1 and 200 pages")), "projects over the page limit should be rejected");

const tooManyComponents = structuredClone(project);
tooManyComponents.pages[0].components = Array.from({ length: 5001 }, (_, index) => ({
  id: `component-${index}`, type: "text", props: {}
}));
assert.ok(core.validateProject(tooManyComponents).some(message => message.includes("more than 5000 components")), "projects over the component limit should be rejected");

const tooDeep = structuredClone(project);
let deepComponent = { id: "deep-0", type: "column", props: {} };
for (let index = 1; index <= 66; index += 1) {
  deepComponent = { id: `deep-${index}`, type: "column", props: {}, children: [deepComponent] };
}
tooDeep.pages[0].components = [deepComponent];
assert.ok(core.validateProject(tooDeep).some(message => message.includes("nesting exceeds 64 levels")), "component trees deeper than 64 levels should be rejected");

const invalidSdkRange = structuredClone(project);
invalidSdkRange.app.minSdk = 36;
invalidSdkRange.app.targetSdk = 35;
assert.ok(core.validateProject(invalidSdkRange).some(message => message.includes("SDK range is invalid")), "inverted Android SDK ranges should be rejected");

const invalidVersionCode = structuredClone(project);
invalidVersionCode.app.versionCode = 0;
assert.ok(core.validateProject(invalidVersionCode).some(message => message.includes("Version code")), "non-positive version codes should be rejected");

const invalidTimestamp = structuredClone(project);
invalidTimestamp.updatedAt = "not-a-date";
assert.ok(core.validateProject(invalidTimestamp).some(message => message.includes("Update timestamp is invalid")), "invalid update timestamps should be rejected");

assert.throws(() => core.parseProjectFile("{"), /not valid JSON/i, "malformed project JSON should produce a controlled import error");


const logicProject = structuredClone(project);
logicProject.logicGraphs = [{
  id: "graph-main", name: "Main flow", scope: "page", pageId: logicProject.pages[0].id,
  nodes: [
    { id: "node-event", kind: "event", type: "screen.open", label: "Screen opened", position: { x: 80, y: 120 }, config: {} },
    { id: "node-action", kind: "action", type: "ui.showToast", label: "Show message", position: { x: 360, y: 120 }, config: { message: "Welcome" } }
  ],
  edges: [{ id: "edge-1", sourceNodeId: "node-event", targetNodeId: "node-action", sourcePort: "next", targetPort: "input" }]
}];
assert.deepEqual(core.validateProject(logicProject), [], "valid page-scoped logic graphs should pass validation");
assert.deepEqual(core.parseProjectFile(core.serializeProject(logicProject)), logicProject, "logic graphs should survive project serialization");
const duplicateLogicNode = structuredClone(logicProject);
duplicateLogicNode.logicGraphs[0].nodes[1].id = "node-event";
assert.ok(core.validateProject(duplicateLogicNode).some(message => message.includes("duplicate node ID")), "duplicate logic node IDs should be rejected");
const danglingLogicEdge = structuredClone(logicProject);
danglingLogicEdge.logicGraphs[0].edges[0].targetNodeId = "missing-node";
assert.ok(core.validateProject(danglingLogicEdge).some(message => message.includes("connection to a missing node")), "logic connections to missing nodes should be rejected");

const duplicateLogicEdge = structuredClone(logicProject);
duplicateLogicEdge.logicGraphs[0].edges.push({ ...duplicateLogicEdge.logicGraphs[0].edges[0], id: "edge-duplicate" });
assert.ok(core.validateProject(duplicateLogicEdge).some(message => message.includes("duplicate connection between the same ports")), "duplicate connections on identical ports should be rejected");
const distinctPortEdges = structuredClone(logicProject);
distinctPortEdges.logicGraphs[0].edges.push({ ...distinctPortEdges.logicGraphs[0].edges[0], id: "edge-alternate-port", sourcePort: "alternate" });
assert.deepEqual(core.validateProject(distinctPortEdges), [], "connections between the same nodes on distinct ports should remain valid");
const missingLogicPage = structuredClone(logicProject);
missingLogicPage.logicGraphs[0].pageId = "missing-page";
assert.ok(core.validateProject(missingLogicPage).some(message => message.includes("references a missing page")), "page-scoped graphs must reference an existing page");
const invalidLogicPosition = structuredClone(logicProject);
invalidLogicPosition.logicGraphs[0].nodes[0].position.x = Number.NaN;
assert.ok(core.validateProject(invalidLogicPosition).some(message => message.includes("node 1 is invalid")), "non-finite graph coordinates should be rejected");
const oversizedLogicGraph = structuredClone(logicProject);
oversizedLogicGraph.logicGraphs[0].nodes = Array.from({ length: 501 }, (_, index) => ({ id: `logic-node-${index}`, kind: "action", type: "test.action", label: "Action", position: { x: 0, y: 0 }, config: {} }));
assert.ok(core.validateProject(oversizedLogicGraph).some(message => message.includes("exceeds 500 nodes")), "logic graphs over the node limit should be rejected");


const routeParamProject = structuredClone(project);
routeParamProject.routeParams = { userId: "route-user", tab: 2, active: true };
assert.deepEqual(core.validateProject(routeParamProject), [], "dedicated route parameters should validate independently of shared variables");
assert.deepEqual(core.parseProjectFile(core.serializeProject(routeParamProject)).routeParams, routeParamProject.routeParams, "route parameters should survive project export/import");
const invalidRouteParamProject = structuredClone(routeParamProject);
invalidRouteParamProject.routeParams.bad = { nested: true };
assert.ok(core.validateProject(invalidRouteParamProject).some(message => message.includes("Route parameters") && message.includes("primitive")), "route parameters must reject nested objects");

const routeReadGraph = {
  id: "route-read-graph", name: "Read route parameters", scope: "page", pageId: project.pages[0].id,
  nodes: [
    { id: "route-event", kind: "event", type: "screen.open", label: "Screen opened", position: { x: 0, y: 0 }, config: {} },
    { id: "route-set", kind: "action", type: "action.set_variable", label: "Capture route user", position: { x: 0, y: 0 }, config: { name: "openedUser", value: "$route.userId" } }
  ],
  edges: [{ id: "route-edge", sourceNodeId: "route-event", targetNodeId: "route-set" }]
};
const routeReadRun = core.runLogicGraph(routeReadGraph, { eventName: "screen.open", routeParams: { userId: "route-user" } });
assert.equal(routeReadRun.variables.openedUser, "route-user", "runtime should resolve dedicated route parameters without merging them into shared variables");
const routeEventPayloadRun = core.runLogicGraph(routeReadGraph, { eventName: "screen.open", payload: { pageId: "details", route: "/details" }, routeParams: { userId: "route-user" } });
assert.equal(routeEventPayloadRun.variables.openedUser, "route-user", "screen-open lifecycle events should have access to incoming route parameters");
assert.equal(routeEventPayloadRun.status, "completed", "screen-open lifecycle event should execute normally");

console.log("NOVA Project Core checks passed (runtime execution assertions included).");


const runtimeGraph = {
  id: "runtime-graph", name: "Runtime flow", scope: "page", pageId: project.pages[0].id,
  nodes: [
    { id: "start", kind: "event", type: "screen.open", label: "Open", position: { x: 0, y: 0 }, config: {} },
    { id: "check", kind: "condition", type: "condition.compare", label: "Check", position: { x: 0, y: 0 }, config: { left: "$event.role", right: "admin", operator: "equals" } },
    { id: "yes", kind: "action", type: "action.show_message", label: "Allowed", position: { x: 0, y: 0 }, config: { message: "Welcome admin" } },
    { id: "no", kind: "variable", type: "variable.set", label: "Denied", position: { x: 0, y: 0 }, config: { name: "access", value: false } }
  ],
  edges: [
    { id: "r1", sourceNodeId: "start", targetNodeId: "check" },
    { id: "r2", sourceNodeId: "check", targetNodeId: "yes", sourcePort: "true" },
    { id: "r3", sourceNodeId: "check", targetNodeId: "no", sourcePort: "false" }
  ]
};
const allowedRun = core.runLogicGraph(runtimeGraph, { eventName: "screen.open", payload: { role: "admin" } });
assert.equal(allowedRun.status, "completed", "supported graph should complete");
assert.deepEqual(allowedRun.effects, [{ type: "show_message", message: "Welcome admin", nodeId: "yes" }], "true condition branch should emit the configured message");
assert.equal(allowedRun.variables.access, undefined, "false branch should not run when condition passes");
const seededVariableRun = core.runLogicGraph(runtimeGraph, { eventName: "screen.open", payload: { role: "admin" }, variables: { sessionCount: 4, profileName: "Alex" } });
assert.equal(seededVariableRun.variables.sessionCount, 4, "runtime should receive previously saved project variables");
assert.equal(seededVariableRun.variables.profileName, "Alex", "runtime should preserve shared values not changed by this graph");
const deniedRun = core.runLogicGraph(runtimeGraph, { eventName: "screen.open", payload: { role: "guest" } });
assert.equal(deniedRun.variables.access, false, "false condition branch should set the variable");
assert.equal(deniedRun.effects.length, 0, "inactive condition branch should not emit effects");
assert.equal(core.runLogicGraph(runtimeGraph, { eventName: "unknown" }).status, "stopped", "unmatched events should stop safely");
const cyclicGraph = { ...runtimeGraph, edges: [...runtimeGraph.edges, { id: "cycle", sourceNodeId: "no", targetNodeId: "check", sourcePort: "next" }] };
const limitedRun = core.runLogicGraph(cyclicGraph, { eventName: "screen.open", payload: { role: "guest" }, maxSteps: 5 });
assert.equal(limitedRun.status, "limit_reached", "cyclic graphs should be bounded by the step limit");

const componentUpdateGraph = {
  id: "component-update-graph", name: "Update preview component", scope: "page", pageId: project.pages[0].id,
  nodes: [
    { id: "change-event", kind: "event", type: "component.change", label: "Input changed", position: { x: 0, y: 0 }, config: {} },
    { id: "update-title", kind: "action", type: "action.set_component_property", label: "Update title", position: { x: 0, y: 0 }, config: { componentId: "title-1", property: "text", value: "$event.value" } }
  ],
  edges: [{ id: "change-to-update", sourceNodeId: "change-event", targetNodeId: "update-title" }]
};
const componentUpdateRun = core.runLogicGraph(componentUpdateGraph, { eventName: "component.change", payload: { value: "Hello from input" } });
assert.deepEqual(componentUpdateRun.effects, [{ type: "set_component_property", componentId: "title-1", property: "text", value: "Hello from input", nodeId: "update-title" }], "component update actions should resolve event values into safe UI effects");
const navigationGraph = {
  id: "navigation-graph", name: "Navigate between pages", scope: "page", pageId: project.pages[0].id,
  nodes: [
    { id: "navigate-event", kind: "event", type: "component.click", label: "Tap", position: { x: 0, y: 0 }, config: {} },
    { id: "navigate-action", kind: "action", type: "action.navigate", label: "Open details", position: { x: 0, y: 0 }, config: { pageId: "details-page", params: JSON.stringify({ userId: "$event.userId", greeting: "$var.greeting", tab: "profile" }) } }
  ],
  edges: [{ id: "navigate-edge", sourceNodeId: "navigate-event", targetNodeId: "navigate-action" }]
};
const navigationRun = core.runLogicGraph(navigationGraph, { eventName: "component.click", payload: { userId: "user-42" }, variables: { greeting: "Welcome" } });
assert.deepEqual(navigationRun.effects, [{ type: "navigate", pageId: "details-page", params: { userId: "user-42", greeting: "Welcome", tab: "profile" }, nodeId: "navigate-action" }], "navigation should emit a destination and resolve route parameters safely");
const invalidNavigationGraph = { ...navigationGraph, nodes: navigationGraph.nodes.map(node => node.id === "navigate-action" ? { ...node, config: { ...node.config, params: "{broken" } } : node) };
const invalidNavigationRun = core.runLogicGraph(invalidNavigationGraph, { eventName: "component.click" });
assert.equal(invalidNavigationRun.effects.length, 0, "invalid navigation JSON must not emit a navigation effect");
assert.ok(invalidNavigationRun.warnings.some(warning => warning.includes("parameters")), "invalid navigation parameters should produce a warning");
const invalidComponentUpdateGraph = { ...componentUpdateGraph, nodes: componentUpdateGraph.nodes.map(node => node.id === "update-title" ? { ...node, config: { ...node.config, property: "onClick" } } : node) };
const invalidComponentUpdateRun = core.runLogicGraph(invalidComponentUpdateGraph, { eventName: "component.change", payload: { value: "ignored" } });
assert.equal(invalidComponentUpdateRun.effects.length, 0, "unsupported component properties should not emit UI effects");
assert.ok(invalidComponentUpdateRun.warnings.some(warning => warning.includes("Unsupported component property")), "unsupported component properties should produce a warning");


const functionGraph = {
  id: "fn-double-graph", name: "Return input", scope: "project",
  nodes: [
    { id: "fn-start", kind: "event", type: "function.invoke", label: "Invoke", position: { x: 0, y: 0 }, config: {} },
    { id: "fn-return", kind: "action", type: "action.function_return", label: "Return amount", position: { x: 0, y: 0 }, config: { value: "$event.amount" } }
  ],
  edges: [{ id: "fn-edge", sourceNodeId: "fn-start", targetNodeId: "fn-return" }]
};
const returnFunction = { id: "fn-return-input", name: "Return input", parameters: ["amount"], graph: functionGraph };
const functionCallerGraph = {
  id: "function-caller", name: "Call function", scope: "page", pageId: project.pages[0].id,
  nodes: [
    { id: "caller-event", kind: "event", type: "component.click", label: "Tap", position: { x: 0, y: 0 }, config: {} },
    { id: "caller-call", kind: "action", type: "action.function_call", label: "Call return function", position: { x: 0, y: 0 }, config: { functionId: returnFunction.id, args: { amount: "$event.amount" }, resultVariable: "answer" } }
  ],
  edges: [{ id: "caller-edge", sourceNodeId: "caller-event", targetNodeId: "caller-call" }]
};
const functionRun = core.runLogicGraph(functionCallerGraph, {
  eventName: "component.click", payload: { amount: 42 }, variables: { shared: "preserved" }, functions: [returnFunction]
});
assert.equal(functionRun.variables.answer, 42, "function return values should be assigned to the caller's result variable");
assert.equal(functionRun.variables.shared, "preserved", "function calls should preserve caller shared variables");
assert.equal(functionRun.variables.local, undefined, "function-local variables must not leak into caller variables");
assert.equal(functionRun.status, "completed", "valid function calls should complete");
const missingFunctionRun = core.runLogicGraph(functionCallerGraph, { eventName: "component.click", payload: { amount: 42 }, functions: [] });
assert.ok(missingFunctionRun.warnings.some(warning => warning.includes("missing function")), "missing function references should warn safely");
const badFunctionArgsGraph = { ...functionCallerGraph, nodes: functionCallerGraph.nodes.map(node => node.id === "caller-call" ? { ...node, config: { ...node.config, args: {} } } : node) };
const badFunctionArgsRun = core.runLogicGraph(badFunctionArgsGraph, { eventName: "component.click", functions: [returnFunction] });
assert.ok(badFunctionArgsRun.warnings.some(warning => warning.includes("every declared parameter")), "missing function arguments should be rejected");
const recursiveFunction = {
  id: "fn-recursive", name: "Recursive", parameters: [],
  graph: {
    id: "fn-recursive-graph", name: "Recursive body", scope: "project",
    nodes: [
      { id: "recursive-event", kind: "event", type: "function.invoke", label: "Invoke", position: { x: 0, y: 0 }, config: {} },
      { id: "recursive-call", kind: "action", type: "action.function_call", label: "Call itself", position: { x: 0, y: 0 }, config: { functionId: "fn-recursive", args: {} } }
    ],
    edges: [{ id: "recursive-edge", sourceNodeId: "recursive-event", targetNodeId: "recursive-call" }]
  }
};
const recursionRun = core.runLogicGraph({ ...functionCallerGraph, nodes: functionCallerGraph.nodes.map(node => node.id === "caller-call" ? { ...node, config: { ...node.config, functionId: "fn-recursive", args: {} } } : node) }, { eventName: "component.click", functions: [recursiveFunction] });
assert.ok(recursionRun.warnings.some(warning => warning.includes("Recursive function call blocked")), "recursive function calls should be blocked");
const functionProject = structuredClone(project);
functionProject.functions = [returnFunction];
assert.deepEqual(core.validateProject(functionProject), [], "valid project functions should pass validation");
assert.deepEqual(core.parseProjectFile(core.serializeProject(functionProject)).functions, functionProject.functions, "function definitions should survive project export/import");
const duplicateFunctionProject = structuredClone(functionProject);
duplicateFunctionProject.functions.push({ ...returnFunction, id: "fn-another" });
assert.ok(core.validateProject(duplicateFunctionProject).some(message => message.includes("Duplicate function name")), "duplicate function names should be rejected");

const branchingFunction = {
  id: "fn-branching", name: "Branching result", parameters: ["amount"],
  graph: {
    id: "fn-branching-graph", name: "Branching result", scope: "project",
    nodes: [
      { id: "branch-start", kind: "event", type: "function.invoke", label: "Invoke", position: { x: 0, y: 0 }, config: {} },
      { id: "branch-condition", kind: "condition", type: "condition.compare", label: "Positive?", position: { x: 0, y: 0 }, config: { left: "$event.amount", operator: "greater_than", right: 0 } },
      { id: "branch-positive", kind: "action", type: "action.function_return", label: "Positive return", position: { x: 0, y: 0 }, config: { value: "positive" } },
      { id: "branch-nonpositive", kind: "action", type: "action.function_return", label: "Non-positive return", position: { x: 0, y: 0 }, config: { value: "non-positive" } }
    ],
    edges: [
      { id: "branch-edge-start", sourceNodeId: "branch-start", targetNodeId: "branch-condition" },
      { id: "branch-edge-yes", sourceNodeId: "branch-condition", targetNodeId: "branch-positive", sourcePort: "true" },
      { id: "branch-edge-no", sourceNodeId: "branch-condition", targetNodeId: "branch-nonpositive", sourcePort: "false" }
    ]
  }
};
const positiveReturnRun = core.runLogicGraph(branchingFunction.graph, { eventName: "function.invoke", payload: { amount: 5 } });
const negativeReturnRun = core.runLogicGraph(branchingFunction.graph, { eventName: "function.invoke", payload: { amount: -2 } });
assert.equal(positiveReturnRun.returnValue, "positive", "function graphs should support a return node on the true branch");
assert.equal(negativeReturnRun.returnValue, "non-positive", "function graphs should support a separate return node on the false branch");
const limitedFunctionRun = core.runLogicGraph(functionCallerGraph, {
  eventName: "component.click", payload: { amount: 42 }, functions: [returnFunction], maxSteps: 2
});
assert.equal(limitedFunctionRun.status, "limit_reached", "nested function work must respect the caller's remaining step budget");

const typedFunction = {
  ...returnFunction,
  id: "fn-typed",
  name: "Typed inputs",
  parameters: ["count", "enabled", "label"],
  parameterSchema: [
    { name: "count", type: "number", required: true },
    { name: "enabled", type: "boolean", required: false, defaultValue: true },
    { name: "label", type: "string", required: false, defaultValue: "default label" }
  ],
  graph: {
    ...functionGraph,
    nodes: functionGraph.nodes.map(node => node.id === "fn-return" ? { ...node, config: { value: "$event.count" } } : node)
  }
};
const typedCallerGraph = {
  ...functionCallerGraph,
  nodes: functionCallerGraph.nodes.map(node => node.id === "caller-call" ? {
    ...node, config: { functionId: typedFunction.id, args: { count: 7 }, resultVariable: "typedResult" }
  } : node)
};
const typedFunctionRun = core.runLogicGraph(typedCallerGraph, {
  eventName: "component.click", functions: [typedFunction]
});
assert.equal(typedFunctionRun.variables.typedResult, 7, "typed function arguments should accept the declared number type");
const wrongTypeRun = core.runLogicGraph({ ...typedCallerGraph, nodes: typedCallerGraph.nodes.map(node => node.id === "caller-call" ? { ...node, config: { ...node.config, args: { count: "7" } } } : node) }, {
  eventName: "component.click", functions: [typedFunction]
});
assert.ok(wrongTypeRun.warnings.some(warning => warning.includes("parameter types")), "function arguments with the wrong type should be rejected");
const invalidDefaultProject = structuredClone(functionProject);
invalidDefaultProject.functions[0].parameterSchema = [{ name: "amount", type: "number", required: false, defaultValue: "not a number" }];
assert.ok(core.validateProject(invalidDefaultProject).some(message => message.includes("default value with the wrong type")), "parameter defaults must match their declared type");

const typedReturnFunction = { ...typedFunction, returnType: "number" };
const typedReturnRun = core.runLogicGraph(typedCallerGraph, {
  eventName: "component.click", functions: [typedReturnFunction]
});
assert.equal(typedReturnRun.variables.typedResult, 7, "declared numeric function returns should pass type validation");
const wrongReturnFunction = {
  ...typedFunction,
  returnType: "number",
  graph: {
    ...typedFunction.graph,
    nodes: typedFunction.graph.nodes.map(node => node.id === "fn-return" ? { ...node, config: { value: "seven" } } : node)
  }
};
const wrongReturnRun = core.runLogicGraph(typedCallerGraph, {
  eventName: "component.click", functions: [wrongReturnFunction]
});
assert.ok(wrongReturnRun.warnings.some(warning => warning.includes("declared number return type")), "mismatched function return values should produce a warning");
assert.equal(wrongReturnRun.variables.typedResult, undefined, "mismatched function returns must not populate the caller result variable");
const voidFunction = { ...typedFunction, returnType: "void" };
const voidRun = core.runLogicGraph(typedCallerGraph, {
  eventName: "component.click", functions: [voidFunction]
});
assert.ok(voidRun.warnings.some(warning => warning.includes("declared void return type")), "void functions should reject explicit return values");
const invalidReturnProject = structuredClone(functionProject);
invalidReturnProject.functions[0].returnType = "object";
assert.ok(core.validateProject(invalidReturnProject).some(message => message.includes("invalid return type")), "function return types must be validated");

assert.ok(Array.isArray(typedFunctionRun.debugSteps), "runtime results should expose structured debugger snapshots");
assert.ok(typedFunctionRun.debugSteps.length >= 2, "the debugger should record each executed function node");
assert.ok(typedFunctionRun.debugSteps.every(step => typeof step.nodeId === "string" && typeof step.nodeLabel === "string" && step.variables && typeof step.warningCount === "number"), "debugger snapshots should include node metadata, variables and warning counts");
assert.equal(typedFunctionRun.debugSteps[0].via, "event", "debugger snapshots should preserve the incoming execution port");
assert.ok(typedFunctionRun.debugSteps.every((step, index, all) => index === 0 || step.step > all[index - 1].step), "nested function debugger steps should use one strictly increasing global timeline");
const nestedDebugSteps = typedFunctionRun.debugSteps.filter(step => step.functionPath.includes(typedFunction.id));
assert.ok(nestedDebugSteps.length >= 2, "nested function nodes should remain identifiable in the caller debugger timeline");
assert.ok(nestedDebugSteps.every(step => step.functionPath[0] === typedFunction.id), "nested debugger entries should identify their owning function path");
assert.ok(nestedDebugSteps.some(step => step.nodeId === "fn-return"), "nested function return nodes should retain their source node identity");
assert.ok(wrongReturnRun.warnings.length > 0, "debugger-compatible results should retain runtime warnings");


const debugGraph = {
  id: "debug-session", name: "Debug session", scope: "page", pageId: "page",
  nodes: [
    { id: "dbg-event", kind: "event", type: "event.start", label: "Start", position: { x: 0, y: 0 }, config: {} },
    { id: "dbg-one", kind: "action", type: "action.set_variable", label: "Set one", position: { x: 0, y: 0 }, config: { name: "count", value: 1 } },
    { id: "dbg-two", kind: "action", type: "action.set_variable", label: "Set two", position: { x: 0, y: 0 }, config: { name: "count", value: 2 } }
  ],
  edges: [
    { id: "dbg-e1", sourceNodeId: "dbg-event", targetNodeId: "dbg-one" },
    { id: "dbg-e2", sourceNodeId: "dbg-one", targetNodeId: "dbg-two" }
  ]
};
let debugSession = core.createLogicExecutionSession(debugGraph, { eventName: "event.start" }, ["dbg-one"]);
assert.equal(debugSession.paused, false, "debug sessions should start ready without executing nodes");
assert.equal(debugSession.stepBudget, 0, "new debug sessions should have a clean zero-step budget");
assert.equal(debugSession.result.debugSteps.length, 0, "new debug sessions should start with an empty timeline");
const firstStepSession = core.stepLogicExecutionSession(debugSession);
assert.equal(firstStepSession.stepBudget, 1, "one Step action should advance exactly one execution budget");
assert.equal(firstStepSession.result.debugSteps.length, 1, "one Step action should execute exactly one node");
assert.equal(firstStepSession.result.debugSteps[0].nodeId, "dbg-event", "the first step should execute the event node");
debugSession = core.stepLogicExecutionSession(firstStepSession);
assert.equal(debugSession.paused, true, "debug sessions should pause when a breakpoint node is reached");
assert.equal(debugSession.hitBreakpointId, "dbg-one", "debug sessions should report the reached breakpoint");
assert.equal(debugSession.result.variables.count, 1, "breakpoint pause should preserve the executed node state");
debugSession = core.continueLogicExecutionSession(debugSession);
assert.equal(debugSession.result.variables.count, 2, "continue should resume beyond the reached breakpoint");
assert.equal(debugSession.result.status, "completed", "continue should finish the graph");
const nestedBreakpointFunction = {
  ...typedFunction,
  graph: {
    ...typedFunction.graph,
    nodes: typedFunction.graph.nodes.map(node => node.id === "fn-return" ? { ...node, config: { ...node.config, breakpoint: true } } : node)
  }
};
const nestedBreakpointSession = core.createLogicExecutionSession(typedCallerGraph, {
  eventName: "component.click", functions: [nestedBreakpointFunction]
}, [`${nestedBreakpointFunction.id}:fn-return`]);
const nestedBreakpointPaused = core.continueLogicExecutionSession(nestedBreakpointSession);
assert.equal(nestedBreakpointPaused.paused, true, "Continue should pause when a breakpoint inside a called function is reached");
assert.equal(nestedBreakpointPaused.hitBreakpointId, `${nestedBreakpointFunction.id}:fn-return`, "nested breakpoint IDs should include their owning function scope");
const nestedBreakpointStep = nestedBreakpointPaused.result.debugSteps.find(step => step.nodeId === "fn-return");
assert.ok(nestedBreakpointStep, "nested breakpoint should preserve its debugger snapshot");
assert.deepEqual(nestedBreakpointStep.functionPath, [nestedBreakpointFunction.id], "nested breakpoint snapshots should retain the owning function path");
assert.equal(nestedBreakpointPaused.result.status, "completed", "a breakpoint on a function return should preserve the completed execution result");
const nestedInnerFunction = { ...typedFunction, id: "fn-inner-debug", name: "Inner debug function" };
const nestedOuterFunction = {
  id: "fn-outer-debug", name: "Outer debug function", parameters: ["count"],
  parameterSchema: [{ name: "count", type: "number", required: true }], returnType: "number",
  graph: {
    id: "fn-outer-debug-graph", name: "Outer debug graph", scope: "project",
    nodes: [
      { id: "outer-start", kind: "event", type: "function.invoke", label: "Outer invoke", position: { x: 0, y: 0 }, config: {} },
      { id: "outer-call-inner", kind: "action", type: "action.function_call", label: "Call inner", position: { x: 0, y: 0 }, config: { functionId: nestedInnerFunction.id, args: { count: "$event.count" }, resultVariable: "innerResult" } },
      { id: "outer-return", kind: "action", type: "action.function_return", label: "Return inner result", position: { x: 0, y: 0 }, config: { value: "$var.innerResult" } }
    ],
    edges: [
      { id: "outer-edge-1", sourceNodeId: "outer-start", targetNodeId: "outer-call-inner" },
      { id: "outer-edge-2", sourceNodeId: "outer-call-inner", targetNodeId: "outer-return" }
    ]
  }
};
const nestedChainCaller = {
  ...typedCallerGraph,
  nodes: typedCallerGraph.nodes.map(node => node.id === "caller-call" ? {
    ...node, config: { functionId: nestedOuterFunction.id, args: { count: 13 }, resultVariable: "nestedResult" }
  } : node)
};
const nestedChainRun = core.runLogicGraph(nestedChainCaller, {
  eventName: "component.click", functions: [nestedOuterFunction, nestedInnerFunction]
});
assert.equal(nestedChainRun.variables.nestedResult, 13, "nested function calls should return values through each caller");
const deepestReturnStep = nestedChainRun.debugSteps.find(step => step.nodeId === "fn-return");
assert.deepEqual(deepestReturnStep.functionPath, [nestedOuterFunction.id, nestedInnerFunction.id], "nested debugger paths should list each function exactly once in call order");
const outerCallStep = nestedChainRun.debugSteps.find(step => step.nodeId === "outer-call-inner");
assert.deepEqual(outerCallStep.functionPath, [nestedOuterFunction.id], "outer function nodes should retain only their own invocation path");
const collidingBreakpointOuter = {
  ...nestedOuterFunction,
  graph: {
    ...nestedOuterFunction.graph,
    nodes: nestedOuterFunction.graph.nodes.map(node => node.id === "outer-return"
      ? { ...node, id: "fn-return", config: { ...node.config, breakpoint: true } }
      : node),
    edges: nestedOuterFunction.graph.edges.map(edge => edge.targetNodeId === "outer-return"
      ? { ...edge, targetNodeId: "fn-return" }
      : edge)
  }
};
const collidingBreakpointSession = core.createLogicExecutionSession(nestedChainCaller, {
  eventName: "component.click", functions: [collidingBreakpointOuter, nestedInnerFunction]
}, [`${collidingBreakpointOuter.id}:fn-return`]);
const collidingBreakpointPaused = core.continueLogicExecutionSession(collidingBreakpointSession);
assert.equal(collidingBreakpointPaused.paused, true, "a breakpoint must match the graph that owns a reused node ID");
const owningCollisionStep = collidingBreakpointPaused.result.debugSteps.find(step => step.nodeId === "fn-return" && step.functionPath.length === 1);
assert.deepEqual(owningCollisionStep?.functionPath, [collidingBreakpointOuter.id], "an outer-function breakpoint must not pause on an inner function node with the same ID");
assert.equal(collidingBreakpointPaused.hitBreakpointId, `${collidingBreakpointOuter.id}:fn-return`, "the collision-safe breakpoint should report the owning function");
const deeplyNestedBreakpointFunction = {
  ...nestedInnerFunction,
  graph: {
    ...nestedInnerFunction.graph,
    nodes: nestedInnerFunction.graph.nodes.map(node => node.id === "fn-return" ? { ...node, config: { ...node.config, breakpoint: true } } : node)
  }
};
const deeplyNestedBreakpointSession = core.createLogicExecutionSession(nestedChainCaller, {
  eventName: "component.click", functions: [nestedOuterFunction, deeplyNestedBreakpointFunction]
}, [`${deeplyNestedBreakpointFunction.id}:fn-return`]);
const deeplyNestedBreakpointPaused = core.continueLogicExecutionSession(deeplyNestedBreakpointSession);
assert.equal(deeplyNestedBreakpointPaused.paused, true, "function-owned breakpoints should also work below the first nesting level");
assert.equal(deeplyNestedBreakpointPaused.hitBreakpointId, `${nestedOuterFunction.id}/${deeplyNestedBreakpointFunction.id}:fn-return`, "deeply nested pauses should report the complete call path");


const resetSession = core.resetLogicExecutionSession(debugSession);
assert.equal(resetSession.stepBudget, 0, "reset should return to a clean, unexecuted position");
assert.equal(resetSession.result.variables.count, undefined, "reset should restore the initial variable snapshot");
assert.equal(resetSession.result.debugSteps.length, 0, "reset should clear the execution timeline");
const firstStepContinue = core.continueLogicExecutionSession(resetSession);
assert.equal(firstStepContinue.paused, true, "Continue from a fresh reset session should pause at the configured breakpoint");
assert.equal(firstStepContinue.hitBreakpointId, "dbg-one", "Continue from a fresh reset session should stop at the first breakpoint");
assert.equal(firstStepContinue.result.status, "limit_reached", "the replay is still incomplete when Continue stops at a breakpoint");
const cappedSession = core.createLogicExecutionSession(debugGraph, { eventName: "event.start", maxSteps: 2 });
assert.equal(cappedSession.maxSteps, 2, "debug sessions should retain the configured maximum step budget");
const cappedResult = core.continueLogicExecutionSession(cappedSession);
assert.equal(cappedResult.stepBudget, 2, "Continue should respect the configured maximum step budget");
assert.equal(cappedResult.result.status, "limit_reached", "the debugger should report when the configured execution budget is exhausted");
assert.equal(core.stepLogicExecutionSession(cappedResult), cappedResult, "Step should not advance beyond the configured execution budget");
const cappedReset = core.resetLogicExecutionSession(cappedResult);
assert.equal(cappedReset.maxSteps, 2, "Reset should preserve the configured maximum step budget");
assert.equal(core.continueLogicExecutionSession(cappedReset).stepBudget, 2, "Continue after Reset should still respect the configured maximum step budget");
const mutableGraph = structuredClone(debugGraph);
const mutableInput = { eventName: "event.start", variables: { seed: 1 } };
const snapshotSession = core.createLogicExecutionSession(mutableGraph, mutableInput);
mutableGraph.nodes[1].config.value = 99;
mutableInput.variables.seed = 9;
const snapshotResult = core.continueLogicExecutionSession(snapshotSession).result;
assert.equal(snapshotResult.variables.count, 2, "debug sessions should execute the graph snapshot captured at session creation");
assert.equal(snapshotResult.variables.seed, 1, "debug sessions should preserve the initial input variable snapshot");


// Data & Backend Studio stores (data models, API definitions, AI providers)
const dataBackendProject = structuredClone(project);
dataBackendProject.dataModels = [{
  id: "data-model-1", name: "Users", description: "Demo model",
  collections: [{ id: "data-model-1-users", name: "users", records: [
    { id: "data-record-1", fields: { name: "A", age: 3, active: true } },
    { id: "data-record-2", fields: { name: "B" } }
  ] }]
}];
dataBackendProject.apiDefinitions = [{ id: "api-def-1", name: "List users", method: "GET", path: "/api/users", description: "Lists users" }];
dataBackendProject.aiProviders = [{ id: "ai-1", name: "OpenAI", kind: "openai", model: "gpt-4o" }];
assert.deepEqual(core.validateProject(dataBackendProject), [], "valid data models, API definitions and AI providers should pass validation");
const dataBackendSerialized = core.serializeProject(dataBackendProject);
const dataBackendParsed = core.parseProjectFile(dataBackendSerialized);
assert.equal(dataBackendParsed.dataModels.length, 1, "data models should survive project export/import");
assert.equal(dataBackendParsed.dataModels[0].collections[0].records[0].fields.age, 3, "data model record fields should survive project export/import");
assert.equal(dataBackendParsed.apiDefinitions[0].method, "GET", "API definitions should survive project export/import");
assert.equal(dataBackendParsed.aiProviders[0].kind, "openai", "AI providers should survive project export/import");
const duplicateDataModelProject = structuredClone(dataBackendProject);
duplicateDataModelProject.dataModels.push({ id: "data-model-1", name: "Duplicate", collections: [] });
assert.ok(core.validateProject(duplicateDataModelProject).some(message => message.includes("Duplicate data model ID")), "duplicate data model IDs should be rejected");
const badApiProject = structuredClone(dataBackendProject);
badApiProject.apiDefinitions[0].method = "PATCH";
assert.ok(core.validateProject(badApiProject).some(message => message.includes("API definition 1 is invalid")), "unsupported API methods should be rejected");
const badRecordProject = structuredClone(dataBackendProject);
badRecordProject.dataModels[0].collections[0].records[0].fields.age = { nested: true };
assert.ok(core.validateProject(badRecordProject).some(message => message.includes("must be a primitive value")), "non-primitive data record fields should be rejected");
const badProviderProject = structuredClone(dataBackendProject);
badProviderProject.aiProviders[0].kind = "unknown";
assert.ok(core.validateProject(badProviderProject).some(message => message.includes("AI provider 1 is invalid")), "unsupported AI provider kinds should be rejected");
const noStoresProject = structuredClone(project);
assert.deepEqual(core.validateProject(noStoresProject), [], "projects without data stores should remain valid");

// Store limits and field rules enforced by the project model.
const tooManyModels = structuredClone(project);
tooManyModels.dataModels = Array.from({ length: 51 }, (_, index) => ({ id: `dm-${index}`, name: `Model ${index}`, collections: [] }));
assert.ok(core.validateProject(tooManyModels).some(message => message.includes("no more than 50 models")), "more than 50 data models should be rejected");

const tooManyCollections = structuredClone(project);
tooManyCollections.dataModels = [{ id: "dm-limit", name: "Wide", collections: Array.from({ length: 21 }, (_, index) => ({ id: `c-${index}`, name: `c${index}`, records: [] })) }];
assert.ok(core.validateProject(tooManyCollections).some(message => message.includes("is invalid")), "more than 20 collections in one model should be rejected");

const tooManyCollectionTotal = structuredClone(project);
tooManyCollectionTotal.dataModels = Array.from({ length: 30 }, (_, modelIndex) => ({
  id: `dm-total-${modelIndex}`, name: `Model ${modelIndex}`,
  collections: Array.from({ length: 18 }, (_, index) => ({ id: `t-${modelIndex}-${index}`, name: `c${index}`, records: [] }))
}));
assert.ok(core.validateProject(tooManyCollectionTotal).some(message => message.includes("more than 500 data model collections")), "more than 500 collections in total should be rejected");

const tooManyRecords = structuredClone(project);
tooManyRecords.dataModels = [{ id: "dm-records", name: "Big", collections: [{ id: "c-records", name: "rows", records: Array.from({ length: 201 }, (_, index) => ({ id: `r-${index}`, fields: {} })) }] }];
assert.ok(core.validateProject(tooManyRecords).some(message => message.includes("is invalid")), "more than 200 records in one collection should be rejected");

const tooManyApis = structuredClone(project);
tooManyApis.apiDefinitions = Array.from({ length: 201 }, (_, index) => ({ id: `api-${index}`, name: `Endpoint ${index}`, method: "GET", path: `/api/${index}` }));
assert.ok(core.validateProject(tooManyApis).some(message => message.includes("no more than 200 definitions")), "more than 200 API definitions should be rejected");

const tooManyProviders = structuredClone(project);
tooManyProviders.aiProviders = Array.from({ length: 51 }, (_, index) => ({ id: `ai-${index}`, name: `Provider ${index}`, kind: "openai", model: "m" }));
assert.ok(core.validateProject(tooManyProviders).some(message => message.includes("no more than 50 providers")), "more than 50 AI providers should be rejected");

const relativePathApi = structuredClone(project);
relativePathApi.apiDefinitions = [{ id: "api-rel", name: "Relative", method: "GET", path: "api/users" }];
assert.ok(core.validateProject(relativePathApi).some(message => message.includes("API definition 1 is invalid")), "API paths must start with a slash");

const blankModel = structuredClone(project);
blankModel.dataModels = [{ id: "dm-blank", name: "   ", collections: [] }];
assert.ok(core.validateProject(blankModel).some(message => message.includes("Data model 1 is invalid")), "blank data model names should be rejected");

const blankProviderModel = structuredClone(project);
blankProviderModel.aiProviders = [{ id: "ai-blank", name: "Local", kind: "local", model: "  " }];
assert.ok(core.validateProject(blankProviderModel).some(message => message.includes("AI provider 1 is invalid")), "blank AI model names should be rejected");

// Component library (saved reusable component templates)
const libraryProject = structuredClone(project);
libraryProject.componentLibrary = [{
  id: "lib-1", name: "Hero header", description: "Reusable hero block", createdAt: "2026-12-22T00:00:00.000Z",
  component: { id: "tpl-1", type: "column", props: { gap: 8 }, children: [
    { id: "tpl-2", type: "text", props: { text: "Hello" } },
    { id: "tpl-3", type: "button", props: { text: "Go" } }
  ] }
}];
assert.deepEqual(core.validateProject(libraryProject), [], "a valid component library should pass validation");

const libraryRoundTrip = core.parseProjectFile(core.serializeProject(libraryProject));
assert.equal(libraryRoundTrip.componentLibrary?.length, 1, "library entries should survive project export/import");
assert.equal(libraryRoundTrip.componentLibrary?.[0].component.children?.length, 2, "nested template children should survive export/import");
assert.equal(libraryRoundTrip.componentLibrary?.[0].component.children?.[0].props.text, "Hello", "template props should survive export/import");

const tooManyLibraryEntries = structuredClone(project);
tooManyLibraryEntries.componentLibrary = Array.from({ length: 101 }, (_, index) => ({
  id: `lib-${index}`, name: `Template ${index}`, createdAt: "2026-12-22T00:00:00.000Z",
  component: { id: `tpl-${index}`, type: "text", props: {} }
}));
assert.ok(core.validateProject(tooManyLibraryEntries).some(message => message.includes("no more than 100 saved components")), "more than 100 library entries should be rejected");

const duplicateLibraryId = structuredClone(libraryProject);
duplicateLibraryId.componentLibrary.push({ ...structuredClone(libraryProject.componentLibrary[0]) });
assert.ok(core.validateProject(duplicateLibraryId).some(message => message.includes("Duplicate library component ID")), "duplicate library IDs should be rejected");

const duplicateLibraryName = structuredClone(libraryProject);
duplicateLibraryName.componentLibrary.push({ id: "lib-2", name: "  HERO HEADER  ", createdAt: "2026-12-22T00:00:00.000Z", component: { id: "tpl-9", type: "text", props: {} } });
assert.ok(core.validateProject(duplicateLibraryName).some(message => message.includes("Duplicate library component name")), "library names should be unique ignoring case and spacing");

const blankLibraryName = structuredClone(project);
blankLibraryName.componentLibrary = [{ id: "lib-blank", name: "   ", createdAt: "2026-12-22T00:00:00.000Z", component: { id: "tpl", type: "text", props: {} } }];
assert.ok(core.validateProject(blankLibraryName).some(message => message.includes("Library component 1 is invalid")), "blank library names should be rejected");

const badLibraryTree = structuredClone(project);
badLibraryTree.componentLibrary = [{ id: "lib-bad", name: "Broken", createdAt: "2026-12-22T00:00:00.000Z", component: { id: "tpl", type: "text", props: {}, children: [{ id: "child", type: "", props: {} }] } }];
assert.ok(core.validateProject(badLibraryTree).some(message => message.includes("needs a component type")), "a template with an invalid child should be rejected");

const libraryMissingAsset = structuredClone(project);
libraryMissingAsset.componentLibrary = [{ id: "lib-asset", name: "Photo card", createdAt: "2026-12-22T00:00:00.000Z", component: { id: "tpl", type: "image", props: { assetId: "missing-asset" } } }];
assert.ok(core.validateProject(libraryMissingAsset).some(message => message.includes("missing image asset")), "templates referencing a deleted asset should be rejected");

const libraryNoTimestamp = structuredClone(project);
libraryNoTimestamp.componentLibrary = [{ id: "lib-time", name: "No timestamp", component: { id: "tpl", type: "text", props: {} } }];
assert.ok(core.validateProject(libraryNoTimestamp).some(message => message.includes("Library component 1 timestamp is invalid")), "library entries need a creation timestamp");

const noLibraryProject = structuredClone(project);
delete noLibraryProject.componentLibrary;
assert.deepEqual(core.validateProject(noLibraryProject), [], "projects without a component library should remain valid");
