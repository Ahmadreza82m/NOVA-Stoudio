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
// The launcher activity must be exported for API 31+ and reference only generated resources.
const manifest = byPath.get("app/src/main/AndroidManifest.xml");
assert.ok(manifest.includes('android:exported="true"'), "the launcher activity must declare android:exported=\"true\"");
// Launcher icon: the adaptive icon must be referenced AND generated (a blank/white icon
// was shipped before, which Android 12+ shows on the splash and launcher).
assert.ok(manifest.includes('android:icon="@mipmap/ic_launcher"'), "the manifest must reference the launcher icon");
assert.ok(
  manifest.includes('android:theme="@android:style/Theme.Material.Light.NoActionBar"'),
  "a NoActionBar theme keeps the app label out of the content area"
);
assert.ok(manifest.includes('android:supportsRtl="true"'), "generated apps must support right-to-left locales");
const launcherIcon = byPath.get("app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml");
assert.ok(launcherIcon, "the adaptive launcher icon must be generated (minSdk 26 covers every device)");
assert.ok(launcherIcon.includes("<adaptive-icon"), "the launcher icon must be an adaptive icon");
assert.ok(launcherIcon.includes("@color/nova_launcher_background"), "the adaptive icon needs its background color");
assert.ok(launcherIcon.includes("@drawable/nova_launcher_foreground"), "the adaptive icon needs its foreground");
assert.ok(
  byPath.get("app/src/main/res/values/colors.xml").includes('name="nova_launcher_background"'),
  "the launcher background color must be defined"
);
const launcherForeground = byPath.get("app/src/main/res/drawable/nova_launcher_foreground.xml");
assert.ok(launcherForeground.includes("<vector"), "the launcher foreground must be a vector drawable");
assert.ok(launcherForeground.includes("android:pathData"), "the launcher foreground must draw a shape");
// Insets: Android 15+ enforces edge-to-edge, so every entry branch pads the system bars.
const generatedAppSources = [
  "app/src/main/kotlin/com/example/novaapp/NovaGeneratedApp.kt"
].map(path => byPath.get(path));
for (const source of generatedAppSources) {
  assert.ok(source.includes("Modifier.systemBarsPadding()"), "the app root must pad system bars for edge-to-edge");
}
// Offline diagnostics: a crash trace and a first-composition marker land in Download.
const mainActivity = byPath.get("app/src/main/kotlin/com/example/novaapp/MainActivity.kt");
assert.ok(mainActivity.includes("setDefaultUncaughtExceptionHandler"), "MainActivity must capture crash traces");
assert.ok(mainActivity.includes("nova-crash.txt"), "crashes must be written to a readable file");
assert.ok(mainActivity.includes("LaunchedEffect"), "MainActivity must record the first successful composition");
assert.ok(mainActivity.includes("nova-status.txt"), "the composition marker must be written to a readable file");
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
// Image assets become real Android drawables with a painter lookup table.
const imageProject = structuredClone(project);
imageProject.resources = [{ id: "Img-1_A", kind: "image", name: "Photo.PNG", path: "images/Photo.PNG" }];
imageProject.pages[0].components.push({ id: "c-img", type: "image", props: { assetId: "Img-1_A", accessibilityLabel: "Hero photo", imageFit: "contain" } });
const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const imageFiles = codegen.generateAndroidProject(imageProject, { imageAssets: { "Img-1_A": pngBytes } });
const imageByPath = new Map(imageFiles.map(file => [file.path, file]));
const drawable = imageByPath.get("app/src/main/res/drawable/nova_img_1_a.png");
assert.ok(drawable, "an exported image must be emitted as an Android drawable resource");
assert.deepEqual(Array.from(drawable.binary ?? []), Array.from(pngBytes), "the drawable bytes must pass through unchanged");
assert.equal(drawable.content, "", "binary files carry their payload in binary, not content");
const imageAssetsKt = imageByPath.get("app/src/main/kotlin/com/example/novaapp/ImageAssets.kt");
assert.ok(imageAssetsKt, "ImageAssets.kt must always exist because the renderer references it");
assert.ok(
  imageAssetsKt.content.includes('"Img-1_A" -> painterResource(R.drawable.nova_img_1_a)'),
  "the painter lookup must map the asset id to its sanitized drawable name"
);
const imageRenderer = imageByPath.get("app/src/main/kotlin/com/example/novaapp/NovaElement.kt").content;
assert.ok(imageRenderer.includes("novaImagePainter(assetId)"), "the image branch must resolve its painter");
assert.ok(imageRenderer.includes("import androidx.compose.foundation.Image"), "Image must be imported to render a drawable");
assert.ok(imageRenderer.includes('import androidx.compose.ui.layout.ContentScale'), "ContentScale must be imported for image fitting");
assert.ok(imageRenderer.includes('"contain" -> ContentScale.Fit'), "imageFit=contain must map to ContentScale.Fit");
assert.ok(imageRenderer.includes("contentDescription"), "the accessibility label must reach the image");
const imageHomeScreen = imageByPath.get("app/src/main/kotlin/com/example/novaapp/screens/Home.kt").content;
assert.ok(
  imageHomeScreen.includes('"accessibilityLabel" to "Hero photo"'),
  "the image element must carry its accessibility label into Kotlin"
);
assert.ok(imageHomeScreen.includes('"imageFit" to "contain"'), "the image fitting mode must be carried into Kotlin");

// Single-page and empty projects also pad the system bars.
const insetSingleProject = structuredClone(project);
insetSingleProject.pages = [insetSingleProject.pages[0]];
const insetSinglePage = codegen.generateAndroidProject(insetSingleProject)
  .find(file => file.path.endsWith("NovaGeneratedApp.kt")).content;
assert.ok(insetSinglePage.includes("Modifier.systemBarsPadding()"), "single-page apps must pad system bars too");
assert.ok(!insetSinglePage.includes("TabRow"), "a single-page app must not show a tab bar");
const insetEmptyProject = structuredClone(project);
insetEmptyProject.pages = [];
const insetEmptyEntry = codegen.generateAndroidProject(insetEmptyProject)
  .find(file => file.path.endsWith("NovaGeneratedApp.kt")).content;
assert.ok(insetEmptyEntry.includes("Modifier.systemBarsPadding()"), "the fallback entry must pad system bars too");

// Android drawables cannot store GIF/AVIF: those assets are skipped, not corrupted.
const gifProject = structuredClone(imageProject);
gifProject.resources = [{ id: "img-gif", kind: "image", name: "anim.gif", path: "images/anim.gif" }];
gifProject.pages[0].components[0].props.assetId = "img-gif";
const gifFiles = codegen.generateAndroidProject(gifProject, { imageAssets: { "img-gif": pngBytes } });
assert.ok(!gifFiles.some(file => file.path.endsWith(".gif")), "unsupported image formats must not be emitted as drawables");
const gifAssetsKt = gifFiles.find(file => file.path.endsWith("ImageAssets.kt")).content;
assert.ok(gifAssetsKt.includes("else -> null") && !gifAssetsKt.includes("anim"), "an unsupported asset must fall back to the empty box");

// Without exported bytes the project still generates and falls back honestly.
const noBytesKt = files.find(file => file.path.endsWith("ImageAssets.kt")).content;
assert.ok(noBytesKt.includes("else -> null"), "the no-asset fallback must be generated");
assert.ok(!noBytesKt.includes("painterResource(R.drawable"), "no drawable may be referenced when none was exported");

const dupFiles = codegen.generateAndroidProject(dupProject);
const dupScreens = dupFiles.filter(file => file.path.includes("/screens/"));
assert.equal(dupScreens.length, 2, "duplicate page names should still generate two screen files");
assert.notEqual(dupScreens[0].path, dupScreens[1].path, "duplicate page names must map to distinct file paths");
console.log("NOVA Codegen checks passed (runtime execution assertions included).");
