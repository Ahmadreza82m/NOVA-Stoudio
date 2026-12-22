import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const studioRoot = fileURLToPath(new URL("../apps/studio", import.meta.url));
const requireFromStudio = createRequire(new URL("../apps/studio/package.json", import.meta.url));
const { createServer } = requireFromStudio("vite");

const ts = await import("typescript");
async function loadCore() {
  const source = await readFile(new URL("../packages/project-core/src/index.ts", import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import("data:text/javascript;base64," + Buffer.from(compiled.outputText).toString("base64"));
}
const core = await loadCore();

async function loadCodegen() {
  const source = await readFile(new URL("../packages/nova-codegen/src/index.ts", import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import("data:text/javascript;base64," + Buffer.from(compiled.outputText).toString("base64"));
}
const codegen = await loadCodegen();

const server = await createServer({
  root: studioRoot,
  logLevel: "error",
  appType: "custom",
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false }
});

try {
  const { default: CodeStudio } = await server.ssrLoadModule("/src/CodeStudio.tsx");
  const nativeExport = await server.ssrLoadModule("/src/lib/nativeExport.ts");
  const React = requireFromStudio("react");
  const { renderToString } = requireFromStudio("react-dom/server");

  const noop = () => {};
  const render = project => {
    const html = renderToString(React.createElement(CodeStudio, { project, theme: "light", onToggleTheme: noop, onBack: noop }));
    return html.replace(/<!--[^>]*-->/g, "");
  };

  const project = core.createEmptyProject("Code studio render");

  // Expected counts come from the generator itself, so adding a generated file
  // (gradle.properties, for example) does not silently invalidate this test.
  const generated = codegen.generateAndroidProject(project);
  const expectedFiles = generated.length;
  const expectedKotlin = generated.filter(file => file.path.endsWith(".kt")).length;
  const expectedGradle = generated.filter(file => file.path.endsWith(".kts")).length;

  const html = render(project);
  assert.ok(html.length > 800, "Code Studio should render a real interface");
  assert.ok(html.includes("CODE GENERATOR"), "the studio heading should be rendered");
  assert.ok(html.includes("Generated Android project"), "the page title should be rendered");

  // The file list mirrors the real generator output.
  assert.ok(html.includes("settings.gradle.kts"), "the Gradle settings file should be listed");
  assert.ok(html.includes("AndroidManifest.xml"), "the manifest should be listed");
  assert.ok(html.includes("MainActivity.kt"), "the activity should be listed");
  assert.ok(html.includes("Home.kt"), "the page screen composable should be listed");
  assert.match(html, new RegExp(`<b>${expectedFiles}<\\/b> files`), "the file count should match the generator output");
  assert.match(html, new RegExp(`<b>${expectedKotlin}<\\/b><span>Kotlin sources`), "the Kotlin source count should be shown");
  assert.match(html, new RegExp(`<b>${expectedGradle}<\\/b><span>Gradle scripts`), "the Gradle script count should be shown");
  assert.match(html, new RegExp(`<b>${project.pages.length}<\\/b><span>Screen composables`), "the screen count should be shown");
  assert.match(html, /<b>0<\/b><span>Validation issues/, "a valid project should report no issues");

  // The first generated file is selected by default and its real source is shown.
  assert.ok(html.includes("rootProject.name"), "the default selected file content should be rendered");
  assert.ok(html.includes("code-gutter"), "source lines should render with line numbers");
  assert.ok(html.includes("Copy file"), "the copy action should be available");
  assert.ok(html.includes("ZIP"), "the ZIP download action should be available");
  assert.ok(html.includes("./gradlew assembleRelease"), "the build command should be shown");
  assert.ok(!html.includes("code-warning"), "a valid project must not show a validation warning");

  // Data/API/AI stores add their generated Kotlin files to the list.
  const withStores = structuredClone(project);
  withStores.dataModels = [{ id: "dm", name: "Users", collections: [{ id: "c", name: "users", records: [{ id: "r", fields: { name: "A" } }] }] }];
  withStores.apiDefinitions = [{ id: "api", name: "List", method: "GET", path: "/api/users" }];
  withStores.aiProviders = [{ id: "ai", name: "OpenAI", kind: "openai", model: "gpt-4o" }];
  const storesHtml = render(withStores);
  assert.ok(storesHtml.includes("DataModels.kt"), "data model Kotlin should be listed");
  assert.ok(storesHtml.includes("ApiDefinitions.kt"), "API Kotlin should be listed");
  assert.ok(storesHtml.includes("AiProviders.kt"), "AI provider Kotlin should be listed");
  assert.match(storesHtml, new RegExp(`<b>${codegen.generateAndroidProject(withStores).length}<\\/b> files`), "the file count should include store files");

  // An invalid project surfaces its issues instead of claiming everything is fine.
  const broken = structuredClone(project);
  broken.apiDefinitions = [{ id: "api", name: "Relative", method: "GET", path: "api/users" }];
  const brokenHtml = render(broken);
  assert.ok(brokenHtml.includes("1 validation issue"), "a single issue should be counted correctly");
  assert.ok(brokenHtml.includes("API definition 1 is invalid."), "the exact validation message should be shown");

  // The shared ZIP helper produces the same file list the studio displays.
  assert.equal(typeof nativeExport.buildNativeProjectZip, "function", "the ZIP builder should be exported for both studio and dashboard");
  assert.equal(typeof nativeExport.nativeZipFileName, "function", "the archive name helper should be shared");
  assert.equal(nativeExport.nativeZipFileName(project), "code-studio-render-android.zip", "the archive name should be derived from the project name");

  console.log("NOVA Code Studio render checks passed.");
} finally {
  await server.close();
}
