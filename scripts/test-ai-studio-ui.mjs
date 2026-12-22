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
  const { default: AISTudio } = await server.ssrLoadModule("/src/AISTudio.tsx");
  const React = requireFromStudio("react");
  const { renderToString } = requireFromStudio("react-dom/server");

  const noop = () => {};
  const render = project => renderToString(React.createElement(AISTudio, { project, theme: "light", onToggleTheme: noop, onBack: noop })).replace(/<!--[^>]*-->/g, "");

  // A project with one configured provider.
  const project = core.createEmptyProject("AI render");
  project.aiProviders = [{ id: "ai-1", name: "OpenAI", kind: "openai", model: "gpt-4o" }];
  project.pages.push({ id: "page-2", name: "Details", route: "/details", components: [] });

  const html = render(project);
  assert.ok(html.length > 1200, "the AI studio should render a real interface");
  assert.ok(html.includes("AI STUDIO"), "the studio heading should be rendered");
  assert.ok(html.includes("Generate screen elements from a description"), "the purpose should be stated");
  assert.ok(html.includes('aria-label="Back to design editor"'), "the back button should return to the design editor");

  // Provider configuration comes from the project's AI store.
  assert.ok(html.includes("OpenAI · gpt-4o"), "the configured provider should be selectable");
  assert.equal((html.match(/<option/g) || []).length, 3, "one provider option plus two screen options");
  assert.ok(html.includes("Home") && html.includes("Details"), "every screen should be an insert target");
  assert.ok(html.includes('type="password"'), "the API key field should be masked");
  assert.ok(html.includes("never written to your project"), "the key handling should be stated honestly");
  assert.ok(html.includes("Endpoint: https://api.openai.com/v1/chat/completions"), "the resolved endpoint should be shown before any request");
  assert.ok(html.includes("Data studio"), "provider management should point at the Data studio");

  // Request form: prompt, quick starts, and a blocked Generate until it is filled.
  assert.ok(html.includes("Describe the elements you want…"), "the prompt field should be rendered");
  assert.ok(html.includes("A login screen with email"), "quick request starters should be offered");
  const generateMatch = html.match(/<button[^>]*class="ai-generate"[^>]*>/);
  assert.ok(generateMatch, "the generate action should be rendered");
  assert.ok(generateMatch[0].includes("disabled"), "generate must be disabled while the request is incomplete");
  assert.ok(html.includes("Enter an API key for this provider."), "the first blocking reason (the missing key) should be visible");

  // Result and activity panels start honest and empty.
  assert.ok(html.includes("Generated components appear here for review"), "the empty result state should be shown");
  assert.ok(html.includes("before anything touches your project"), "the empty state should promise no side effects");
  assert.ok(html.includes("Requests, replies and insertions are listed here"), "the empty activity state should be shown");
  assert.ok(html.includes("Saved on this device"), "the save state should be rendered");

  // A local provider without an endpoint blocks with the right message.
  const localProject = structuredClone(project);
  localProject.aiProviders = [{ id: "ai-2", name: "Ollama", kind: "local", model: "llama3" }];
  const localHtml = render(localProject);
  assert.ok(localHtml.includes("Ollama · llama3"), "the local provider should be selectable");
  assert.ok(localHtml.includes("This provider needs an endpoint URL"), "a local provider without an endpoint should be blocked before fetch");
  assert.ok(localHtml.includes("Not required for local providers"), "the key placeholder should match the provider kind");
  assert.ok(localHtml.includes("Endpoint: not set"), "a missing endpoint should be reported as not set");

  // No provider at all: explain where to add one instead of showing a dead form.
  const noProvider = structuredClone(project);
  delete noProvider.aiProviders;
  const emptyHtml = render(noProvider);
  assert.ok(emptyHtml.includes("No AI provider configured"), "the missing-provider state should be shown");
  assert.ok(emptyHtml.includes("add a provider under the AI tab"), "the empty state should say exactly where to add one");
  assert.ok(!emptyHtml.includes("Describe the elements"), "no request form without a provider");

  console.log("NOVA AI Studio render checks passed.");
} finally {
  await server.close();
}
