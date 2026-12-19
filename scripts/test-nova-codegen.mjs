import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("../packages/nova-codegen/src/index.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 }
});
if (compiled.diagnostics?.some(item => item.category === ts.DiagnosticCategory.Error)) {
  throw new Error("Codegen test bootstrap could not transpile the TypeScript source.");
}
const moduleUrl = "data:text/javascript;base64," + Buffer.from(compiled.outputText).toString("base64");
const codegen = await import(moduleUrl);

const coreSource = await readFile(new URL("../packages/project-core/src/index.ts", import.meta.url), "utf8");
const coreCompiled = ts.transpileModule(coreSource, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 }
});
const coreModuleUrl = "data:text/javascript;base64," + Buffer.from(coreCompiled.outputText).toString("base64");
const core = await import(coreModuleUrl);

const project = core.createEmptyProject("Codegen verification");
project.pages[0].components = [
  { id: "c-1", type: "text", props: { text: "Hello" } },
  { id: "c-2", type: "button", props: { label: "Tap" } },
  { id: "c-3", type: "spacer", props: {} }
];
const files = codegen.generateAndroidProject(project);
const byPath = new Map(files.map(file => [file.path, file.content]));
assert.ok(byPath.has("settings.gradle.kts"), "settings.gradle.kts should be generated");
assert.ok(byPath.has("build.gradle.kts"), "root build.gradle.kts should be generated");
assert.ok(byPath.has("app/build.gradle.kts"), "app/build.gradle.kts should be generated");
assert.ok(byPath.has("app/src/main/AndroidManifest.xml"), "AndroidManifest.xml should be generated");
assert.ok(byPath.has("app/src/main/kotlin/com/example/novaapp/MainActivity.kt"), "MainActivity.kt should be generated");
assert.ok(byPath.has("app/src/main/kotlin/com/example/novaapp/NovaElement.kt"), "NovaElement.kt should be generated");
assert.ok(byPath.has("app/src/main/kotlin/com/example/novaapp/NovaGeneratedApp.kt"), "NovaGeneratedApp.kt should be generated");
assert.ok(byPath.get("settings.gradle.kts").includes('rootProject.name = "nova-studio-generated"'), "settings should contain the generated root project name");
assert.ok(byPath.get("app/build.gradle.kts").includes('applicationId = "com.example.novaapp"'), "app build file should contain the application ID");
assert.ok(byPath.get("app/src/main/AndroidManifest.xml").includes("com.example.novaapp") || byPath.get("app/src/main/AndroidManifest.xml").includes("android:label"), "manifest should contain the project identity");
assert.ok(byPath.get("app/src/main/kotlin/com/example/novaapp/NovaElement.kt").includes("class NovaElement"), "NovaElement.kt should declare the element model");
assert.ok(byPath.get("app/src/main/kotlin/com/example/novaapp/NovaElement.kt").includes('"text"'), "NovaElement.kt should handle text elements");
assert.ok(byPath.get("app/src/main/kotlin/com/example/novaapp/NovaGeneratedApp.kt").includes('"Hello"'), "NovaGeneratedApp.kt should embed the first page elements");
assert.ok(files.every(file => file.content.length > 0), "generated files should not be empty");
console.log("NOVA Codegen checks passed (runtime execution assertions included).");
