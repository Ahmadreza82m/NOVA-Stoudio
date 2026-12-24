import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const studioRoot = fileURLToPath(new URL("../apps/studio", import.meta.url));
const requireFromStudio = createRequire(new URL("../apps/studio/package.json", import.meta.url));
const { createServer } = requireFromStudio("vite");

async function loadCore() {
  const source = await readFile(new URL("../packages/project-core/src/index.ts", import.meta.url), "utf8");
  const ts = await import("typescript");
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import("data:text/javascript;base64," + Buffer.from(compiled.outputText).toString("base64"));
}
const core = await loadCore();

const server = await createServer({
  root: studioRoot,
  logLevel: "error",
  appType: "custom",
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false }
});

const originalFetch = globalThis.fetch;
try {
  const nativeExport = await server.ssrLoadModule("/src/lib/nativeExport.ts");
  const JSZip = requireFromStudio("jszip");

  // The Gradle wrapper is fetched from the dev server; answer with fixed bytes.
  globalThis.fetch = async () => ({ ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer });

  const project = core.createEmptyProject("Native export verification");
  project.resources = [{ id: "Img-1_A", kind: "image", name: "Photo.PNG", path: "images/Photo.PNG" }];
  project.pages[0].components.push({ id: "c-img", type: "image", props: { assetId: "Img-1_A" } });
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

  const { blob, files } = await nativeExport.buildNativeProjectZip(project, "/", { "Img-1_A": pngBytes });
  assert.ok(blob.size > 0, "the ZIP must not be empty");
  assert.ok(files.some(file => file.binary), "the generated file list must carry the drawable bytes");

  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const paths = Object.keys(zip.files);
  assert.ok(paths.includes("settings.gradle.kts"), "text sources must be in the ZIP");
  assert.ok(paths.includes("gradlew"), "the Gradle wrapper script must be in the ZIP");
  assert.ok(paths.includes("gradle/wrapper/gradle-wrapper.jar"), "the wrapper jar must be in the ZIP");
  const drawablePath = "app/src/main/res/drawable/nova_img_1_a.png";
  assert.ok(paths.includes(drawablePath), "the drawable must be packed into the ZIP at its Android resource path");
  const packed = await zip.file(drawablePath).async("uint8array");
  assert.deepEqual(Array.from(packed), Array.from(pngBytes), "the packed drawable bytes must round-trip exactly");
  const imageAssetsKt = await zip.file("app/src/main/kotlin/com/example/novaapp/ImageAssets.kt").async("string");
  assert.ok(imageAssetsKt.includes("painterResource(R.drawable.nova_img_1_a)"), "the ZIP must contain the painter lookup for the packed drawable");
  const wrapperJar = await zip.file("gradle/wrapper/gradle-wrapper.jar").async("uint8array");
  assert.deepEqual(Array.from(wrapperJar), [1, 2, 3, 4], "wrapper bytes come from the fetched asset");

  // Without any asset bytes (no IndexedDB, as in a plain export) the ZIP still builds
  // and simply ships the honest empty-box fallback.
  const fallback = await nativeExport.buildNativeProjectZip(project, "/");
  const fallbackZip = await JSZip.loadAsync(await fallback.blob.arrayBuffer());
  assert.ok(!Object.keys(fallbackZip.files).some(path => path.endsWith(".png")), "no drawable may be packed when no bytes were available");
  const fallbackKt = await fallbackZip.file("app/src/main/kotlin/com/example/novaapp/ImageAssets.kt").async("string");
  assert.ok(fallbackKt.includes("else -> null"), "the fallback lookup must still compile");

  console.log("NOVA Native export checks passed (ZIP contents, drawable round-trip, wrapper, fallback).");
} finally {
  globalThis.fetch = originalFetch;
  await server.close();
}
