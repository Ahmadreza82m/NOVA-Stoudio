import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const studioRoot = fileURLToPath(new URL("../apps/studio", import.meta.url));
const requireFromStudio = createRequire(new URL("../apps/studio/package.json", import.meta.url));
const { createServer } = requireFromStudio("vite");

const coreSource = await readFile(new URL("../packages/project-core/src/index.ts", import.meta.url), "utf8");
const ts = await import("typescript");
const coreCompiled = ts.transpileModule(coreSource, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 }
});
const core = await import("data:text/javascript;base64," + Buffer.from(coreCompiled.outputText).toString("base64"));

const server = await createServer({
  root: studioRoot,
  logLevel: "error",
  appType: "custom",
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false }
});

try {
  const { default: DataStudio } = await server.ssrLoadModule("/src/DataStudio.tsx");
  // react and react-dom stay external to the SSR runner: require them natively so the
  // component and renderToString share one React instance.
  const React = requireFromStudio("react");
  const { renderToString } = requireFromStudio("react-dom/server");

  const project = core.createEmptyProject("Data studio render");
  project.dataModels = [{ id: "dm-1", name: "Users", collections: [{ id: "c-1", name: "users", records: [{ id: "r-1", fields: { name: "Ada", age: 36, active: true } }] }] }];
  project.apiDefinitions = [{ id: "api-1", name: "List users", method: "GET", path: "/api/users" }];
  project.aiProviders = [{ id: "ai-1", name: "OpenAI", kind: "openai", model: "gpt-4o" }];

  const noop = () => {};
  const render = element => {
    const html = renderToString(React.createElement(DataStudio, { project: element, theme: "light", onToggleTheme: noop, onBack: noop }));
    // React inserts comment nodes between adjacent text and expressions; strip them for assertions.
    return html.replace(/<!--[^>]*-->/g, "");
  };

  const html = render(project);
  assert.ok(html.length > 500, "Data Studio should render a real interface");
  assert.ok(html.includes("DATA"), "the studio heading should be rendered");
  assert.ok(html.includes("Data models"), "the model tab should be rendered");
  assert.ok(html.includes("Users"), "existing data models should be listed");
  assert.ok(html.includes("users"), "collections of the selected model should be listed");
  assert.ok(html.includes("Record 1"), "records of the selected collection should be listed");
  assert.ok(html.includes("Stores valid"), "a valid project should report valid stores");
  assert.ok(html.includes("1 collections"), "the collection summary should count existing collections");
  assert.ok(html.includes("1 endpoints"), "the summary should count existing endpoints");
  assert.ok(html.includes("1 providers"), "the summary should count existing providers");

  // A project with a broken store must surface the problem instead of claiming validity.
  const broken = structuredClone(project);
  broken.apiDefinitions[0].method = "PATCH";
  const brokenHtml = render(broken);
  assert.ok(brokenHtml.includes("Stores need attention"), "invalid stores should be reported");
  assert.ok(!brokenHtml.includes("Stores valid"), "an invalid project must not claim valid stores");
  assert.ok(brokenHtml.includes("API definition 1 is invalid."), "the exact validation message should be shown");

  // Empty stores must render without crashing and offer the empty states.
  const empty = core.createEmptyProject("Empty stores");
  const emptyHtml = render(empty);
  assert.ok(emptyHtml.includes("Select or create a data model"), "an empty project should show the empty state");
  assert.ok(emptyHtml.includes("No data models yet"), "an empty project should offer to create the first model");
  assert.ok(emptyHtml.includes("0 endpoints"), "an empty project should report zero endpoints");

  // A model with no collections and a selected model must render its sections.
  const withModel = structuredClone(project);
  withModel.dataModels[0].collections = [];
  const withModelHtml = render(withModel);
  assert.ok(withModelHtml.includes("No collections in this model yet"), "a model without collections should render its empty state");
  assert.ok(withModelHtml.includes("No API definitions yet") === false, "the API list is not shown while the models tab is active");

  console.log("NOVA Data Studio render checks passed.");
} finally {
  await server.close();
}
