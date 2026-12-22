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
  const { default: PreviewStudio } = await server.ssrLoadModule("/src/PreviewStudio.tsx");
  const React = requireFromStudio("react");
  const { renderToString } = requireFromStudio("react-dom/server");

  const noop = () => {};
  const render = project => renderToString(React.createElement(PreviewStudio, { project, theme: "light", onToggleTheme: noop, onBack: noop })).replace(/<!--[^>]*-->/g, "");

  const project = core.createEmptyProject("Preview render");
  project.pages[0].components.push({ id: "btn-1", type: "button", props: { text: "Save" } });
  project.pages.push({ id: "page-2", name: "Details", route: "/details", components: [{ id: "t-2", type: "text", props: { text: "Second screen" } }] });

  const html = render(project);
  assert.ok(html.length > 800, "the preview studio should render a real interface");

  // Back navigation and header actions.
  assert.ok(html.includes('aria-label="Back to design editor"'), "the back button should return to the design editor");
  assert.ok(html.includes("Reset"), "the preview should offer a reset action");

  // Device toolbar: four devices plus orientation, zoom and page selection.
  for (const label of ["Phone", "Tablet", "Foldable", "Desktop"]) assert.ok(html.includes(label), `${label} should be a preview device option`);
  assert.ok(html.includes('aria-label="Preview zoom"'), "the zoom control should be labelled");
  assert.ok(html.includes('aria-label="Preview page"'), "the page selector should be labelled");
  assert.ok(html.includes("Home") && html.includes("Details"), "both screens should be selectable");
  assert.ok(html.includes("390 × 844 px"), "the default phone frame size should be shown");
  assert.ok(html.includes('aria-pressed="true"'), "the active device should be marked pressed");

  // The screen renders the real project components.
  assert.ok(html.includes("Save"), "the page button should render in the frame");
  assert.ok(html.includes("preview-screen"), "the device screen should be rendered");
  assert.ok(!html.includes('draggable="true"'), "preview mode must not make elements draggable");

  // Runtime side panel with its empty activity state.
  assert.ok(html.includes("Runtime"), "the runtime panel should be rendered");
  assert.ok(html.includes("Elements"), "the element count should be shown");
  assert.ok(html.includes("Variables"), "the variable count should be shown");
  assert.ok(html.includes("Interact with the preview"), "the empty activity state should explain what to do");
  assert.ok(html.includes("transitions stop at 12"), "the navigation safety limit should be documented in the UI");

  // An empty screen reports itself instead of rendering a blank frame.
  const emptyProject = core.createEmptyProject("Empty preview");
  const emptyHtml = render(emptyProject);
  assert.ok(emptyHtml.includes("This screen has no elements yet"), "an empty screen should say so");
  assert.ok(emptyHtml.includes("Home"), "the empty project still lists its screen");

  console.log("NOVA Preview Studio render checks passed.");
} finally {
  await server.close();
}
