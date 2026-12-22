import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const studioRoot = fileURLToPath(new URL("../apps/studio", import.meta.url));
const requireFromStudio = createRequire(new URL("../apps/studio/package.json", import.meta.url));
const { createServer } = requireFromStudio("vite");

const ts = await import("typescript");
async function load(relativePath) {
  const source = await readFile(new URL(relativePath, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import("data:text/javascript;base64," + Buffer.from(compiled.outputText).toString("base64"));
}
const core = await load("../packages/project-core/src/index.ts");

const server = await createServer({
  root: studioRoot,
  logLevel: "error",
  appType: "custom",
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false }
});

try {
  const { default: VisualEditor } = await server.ssrLoadModule("/src/VisualEditor.tsx");
  const React = requireFromStudio("react");
  const { renderToString } = requireFromStudio("react-dom/server");

  const noop = () => {};
  const render = project => renderToString(React.createElement(VisualEditor, {
    project, theme: "light", onToggleTheme: noop, onBack: noop, onOpenLogic: noop, onOpenData: noop, onOpenCode: noop, onOpenPreview: noop, onOpenAI: noop
  })).replace(/<!--[^>]*-->/g, "");

  // A project with one element and one saved library template.
  const project = core.createEmptyProject("Visual editor render");
  project.pages[0].components.push({ id: "comp-1", type: "text", props: { text: "Hello" } });
  project.componentLibrary = [{
    id: "lib-1", name: "Hero header", createdAt: "2026-12-22T00:00:00.000Z",
    component: { id: "tpl-1", type: "column", props: { gap: 8 }, children: [{ id: "tpl-2", type: "text", props: { text: "Saved" } }] }
  }];

  const html = render(project);
  assert.ok(html.length > 2000, "the visual editor should render a real interface");

  // Toolbar wiring for the other studios.
  assert.ok(html.includes("Logic"), "the Logic entry point should be rendered");
  assert.ok(html.includes("Data"), "the Data entry point should be rendered");
  assert.ok(html.includes("Code"), "the Code entry point should be rendered");

  // Component library section.
  assert.ok(html.includes("My library"), "the saved library section should be rendered");
  assert.ok(html.includes("Hero header"), "saved templates should be listed");
  assert.ok(html.includes("2 elements"), "the template element count should be shown");
  assert.ok(html.includes("Library component name"), "the save form should be rendered");
  assert.ok(html.includes("Save"), "the save action should be available");
  assert.ok(html.includes("Delete Hero header"), "each entry should offer deletion");

  // The palette and layers still render alongside it.
  assert.ok(html.includes("Components"), "the component palette should be rendered");
  assert.ok(html.includes("Layers"), "the layer tree should be rendered");
  assert.ok(html.includes("Hello"), "existing elements should be rendered in the layer tree");

  // An empty project renders the empty library state instead of a broken list.
  const empty = core.createEmptyProject("Empty library");
  const emptyHtml = render(empty);
  assert.ok(emptyHtml.includes("No saved components yet"), "an empty library should show its empty state");
  assert.ok(emptyHtml.includes("Select an element first"), "the save input should explain that nothing is selected");
  assert.ok(!emptyHtml.includes("Delete "), "no delete actions without entries");

  console.log("NOVA Visual Editor render checks passed.");
} finally {
  await server.close();
}
