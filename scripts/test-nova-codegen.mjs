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
project.pages.push({ id: "page-settings", name: "Settings", route: "/settings", components: [{ id: "c-4", type: "text", props: { text: "Settings" } }] });
project.dataModels = [{ id: "dm-1", name: "Users", collections: [{ id: "dm-1-c", name: "users", records: [] }] }];
project.apiDefinitions = [{ id: "api-1", name: "List users", method: "GET", path: "/api/users" }];
project.aiProviders = [{ id: "ai-1", name: "OpenAI", kind: "openai", model: "gpt-4o" }];
const files = codegen.generateAndroidProject(project);
const byPath = new Map(files.map(file => [file.path, file.content]));
assert.ok(byPath.has("settings.gradle.kts"), "settings.gradle.kts should be generated");
assert.ok(byPath.has("build.gradle.kts"), "root build.gradle.kts should be generated");
assert.ok(byPath.has("app/build.gradle.kts"), "app/build.gradle.kts should be generated");
assert.ok(byPath.has("app/src/main/AndroidManifest.xml"), "AndroidManifest.xml should be generated");
assert.ok(byPath.has("app/src/main/kotlin/com/example/novaapp/MainActivity.kt"), "MainActivity.kt should be generated");
assert.ok(byPath.has("app/src/main/kotlin/com/example/novaapp/NovaElement.kt"), "NovaElement.kt should be generated");
assert.ok(byPath.has("app/src/main/kotlin/com/example/novaapp/NovaGeneratedApp.kt"), "NovaGeneratedApp.kt should be generated");
assert.ok(byPath.has("app/src/main/kotlin/com/example/novaapp/screens/Home.kt"), "a Kotlin file should be generated per page (Home)");
assert.ok(byPath.has("app/src/main/kotlin/com/example/novaapp/screens/Settings.kt"), "a Kotlin file should be generated per page (Settings)");
assert.ok(byPath.has("app/src/main/kotlin/com/example/novaapp/DataModels.kt"), "DataModels.kt should be generated");
assert.ok(byPath.has("app/src/main/kotlin/com/example/novaapp/ApiDefinitions.kt"), "ApiDefinitions.kt should be generated");
assert.ok(byPath.has("app/src/main/kotlin/com/example/novaapp/AiProviders.kt"), "AiProviders.kt should be generated");
assert.ok(byPath.get("app/src/main/kotlin/com/example/novaapp/DataModels.kt").includes("NovaDataModel"), "DataModels.kt should declare data model classes");
assert.ok(byPath.get("app/src/main/kotlin/com/example/novaapp/ApiDefinitions.kt").includes("NovaApiDefinition"), "ApiDefinitions.kt should declare API definition classes");
assert.ok(byPath.get("app/src/main/kotlin/com/example/novaapp/AiProviders.kt").includes("NovaAiProvider"), "AiProviders.kt should declare provider classes");
assert.ok(byPath.get("settings.gradle.kts").includes('rootProject.name = "nova-studio-generated"'), "settings should contain the generated root project name");
assert.ok(byPath.get("settings.gradle.kts").includes('include(":app")'), "settings must include the app module, otherwise no Gradle task exists to build");
assert.ok(byPath.has("gradle.properties"), "gradle.properties should be generated");
assert.ok(byPath.get("gradle.properties").includes("android.useAndroidX=true"), "gradle.properties must enable AndroidX or :app:checkReleaseAarMetadata fails on androidx.* dependencies");
const appBuild = byPath.get("app/build.gradle.kts");
assert.ok(appBuild.includes("sourceCompatibility = JavaVersion.VERSION_17"), "the Java target must be pinned to 17");
assert.ok(appBuild.includes('jvmTarget = "17"'), "the Kotlin target must match the Java target or compileReleaseKotlin fails JVM-target validation");
assert.ok(byPath.get("app/build.gradle.kts").includes('applicationId = "com.example.novaapp"'), "app build file should contain the application ID");
assert.ok(byPath.get("app/src/main/AndroidManifest.xml").includes("com.example.novaapp") || byPath.get("app/src/main/AndroidManifest.xml").includes("android:label"), "manifest should contain the project identity");
assert.ok(byPath.get("app/src/main/kotlin/com/example/novaapp/NovaElement.kt").includes("class NovaElement"), "NovaElement.kt should declare the element model");
assert.ok(byPath.get("app/src/main/kotlin/com/example/novaapp/NovaElement.kt").includes('"text"'), "NovaElement.kt should handle text elements");
const renderer = byPath.get("app/src/main/kotlin/com/example/novaapp/NovaElement.kt");
assert.ok(renderer.includes("import androidx.compose.foundation.layout.Column"), "Column lives in foundation.layout, not material3 (a material3 import does not compile)");
assert.ok(renderer.includes("import androidx.compose.foundation.layout.Row"), "Row lives in foundation.layout, not material3");
assert.ok(renderer.includes("import androidx.compose.runtime.Composable"), "@Composable must be imported for the renderer functions");
assert.ok(renderer.includes("import androidx.compose.ui.Modifier\n"), "Modifier is declared in package androidx.compose.ui (ui.Modifier.Modifier does not resolve)");
assert.ok(!renderer.includes("import androidx.compose.ui.Modifier.Modifier"), "the wrong Modifier import must not be generated");
assert.ok(renderer.includes("@Composable\nfun renderNovaComponents("), "renderNovaComponents must be a composable or Kotlin rejects its calls");
assert.ok(renderer.includes("@Composable\nfun renderNovaElement("), "renderNovaElement must be a composable or Kotlin rejects its calls");
const appEntry = byPath.get("app/src/main/kotlin/com/example/novaapp/NovaGeneratedApp.kt");
assert.ok(
  appEntry.includes("HomeScreen()"),
  "NovaGeneratedApp should render screen composables instead of duplicating its elements"
);
assert.ok(
  appEntry.includes("SettingsScreen()"),
  "every generated page must be reachable from the app entry point, not only the first one"
);
assert.ok(appEntry.includes("TabRow"), "a multi-page app needs a real tab bar to switch pages");
assert.ok(
  appEntry.includes("import androidx.compose.material3.TabRow"),
  "TabRow must be imported from material3"
);
assert.ok(
  appEntry.includes("rememberSaveable"),
  "the selected page must survive configuration changes"
);
assert.ok(
  appEntry.includes("else -> HomeScreen()"),
  "an out-of-range page index must fall back to the first screen"
);

// A single-page app renders its screen directly — no dead tab bar.
const singleProject = core.createEmptyProject("Single page");
const singleEntry = new Map(
  codegen.generateAndroidProject(singleProject).map(file => [file.path, file.content])
).get("app/src/main/kotlin/com/example/novaapp/NovaGeneratedApp.kt");
assert.ok(singleEntry.includes("HomeScreen()"), "a one-page app should render its screen");
assert.ok(!singleEntry.includes("TabRow"), "a one-page app must not show a tab bar");
assert.ok(
  byPath.get("app/src/main/kotlin/com/example/novaapp/screens/Home.kt").includes('"Hello"'),
  "the Home screen should embed its own page elements"
);
assert.ok(files.every(file => file.content.length > 0), "generated files should not be empty");

// Every Kotlin file must declare the app namespace package (otherwise references do not resolve).
const kotlinFiles = files.filter(file => file.path.endsWith(".kt"));
for (const file of kotlinFiles) {
  assert.ok(
    file.content.includes(`package com.example.novaapp`),
    `${file.path} should declare the application namespace package`
  );
  assert.ok(!file.content.split("\n").some(line => line.startsWith("package ") && line.endsWith(";")),
    `${file.path} must not use a semicolon after its package statement (invalid Kotlin)`);
}
// renderNovaComponents must be declared exactly once across the whole module (redeclaration is a compile error).
const rendererDeclarations = kotlinFiles.reduce(
  (count, file) => count + (file.content.match(/^fun renderNovaComponents\(/gm) ?? []).length, 0);
assert.equal(rendererDeclarations, 1, "renderNovaComponents should be declared exactly once across generated files");
assert.ok(
  byPath.get("app/src/main/kotlin/com/example/novaapp/NovaElement.kt").includes("fun renderNovaComponents("),
  "the shared renderer helper should live in NovaElement.kt"
);
// The launcher activity must be exported for API 31+ and must not reference missing resources.
const manifest = byPath.get("app/src/main/AndroidManifest.xml");
assert.ok(manifest.includes('android:exported="true"'), "the launcher activity must declare android:exported=\"true\"");
assert.ok(!manifest.includes("@mipmap/ic_launcher"), "the manifest must not reference launcher icons that are not generated");
// Compose compiler plugin must use the official id with declared versions in the root build.
assert.ok(byPath.get("build.gradle.kts").includes('id("com.android.application") version'), "root build should pin the Android plugin version");
assert.ok(byPath.get("app/build.gradle.kts").includes('id("org.jetbrains.kotlin.plugin.compose")'), "app build should use the official Compose compiler plugin id");
// Page composables must not collide with each other or with reserved top-level names.
const screenFiles = kotlinFiles.filter(file => file.path.includes("/screens/"));
const screenFunctions = screenFiles.flatMap(file => [...file.content.matchAll(/^fun (\w+)\(/gm)].map(match => match[1]));
assert.equal(new Set(screenFunctions).size, screenFunctions.length, "page composable names must be unique");
// Duplicate page names must produce distinct files instead of overwriting each other.
const dupProject = core.createEmptyProject("Duplicate pages");
dupProject.pages[0].name = "Home";
dupProject.pages.push({ id: "p-2", name: "Home", route: "/home2", components: [] });
const dupFiles = codegen.generateAndroidProject(dupProject);
const dupScreens = dupFiles.filter(file => file.path.includes("/screens/"));
assert.equal(dupScreens.length, 2, "duplicate page names should still generate two screen files");
assert.notEqual(dupScreens[0].path, dupScreens[1].path, "duplicate page names must map to distinct file paths");
console.log("NOVA Codegen checks passed (runtime execution assertions included).");
