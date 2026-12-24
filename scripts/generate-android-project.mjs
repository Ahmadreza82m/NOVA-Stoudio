import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync, crc32 } from "node:zlib";
import ts from "typescript";

/** A structurally valid 1x1 RGB PNG so aapt2 accepts the generated drawable in CI. */
function tinyPng() {
  const ihdr = Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]);
  const scanline = Buffer.from([0, 255, 0, 0]);
  const idat = deflateSync(scanline);
  const make = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const len = Buffer.from([data.length >>> 24, (data.length >>> 16) & 255, (data.length >>> 8) & 255, data.length & 255]);
    const crc = crc32(body);
    return Buffer.concat([len, body, Buffer.from([(crc >>> 24) & 255, (crc >>> 16) & 255, (crc >>> 8) & 255, crc & 255])]);
  };
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), make("IHDR", ihdr), make("IDAT", idat), make("IEND", Buffer.alloc(0))]);
}

const source = await readFile(new URL("../packages/nova-codegen/src/index.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 }
});
if (compiled.diagnostics?.some(item => item.category === ts.DiagnosticCategory.Error)) {
  throw new Error("Codegen generation could not transpile the TypeScript source.");
}
const moduleUrl = "data:text/javascript;base64," + Buffer.from(compiled.outputText).toString("base64");
const codegen = await import(moduleUrl);

const projectPath = process.argv[2] ?? new URL("../scripts/sample-nova-project.json", import.meta.url).pathname;
const outputDir = process.argv[3] ?? "nova-android-project";
const project = JSON.parse(await readFile(projectPath, "utf8"));
const novaProject = project.project ?? project;
// CI has no IndexedDB, so the smoke build attaches a synthetic pixel image to
// exercise the res/drawable emission and the painterResource lookup end to end.
novaProject.resources = [...(novaProject.resources ?? []), { id: "ci-pixel", kind: "image", name: "ci-pixel.png", path: "images/ci-pixel.png" }];
const files = codegen.generateAndroidProject(novaProject, { imageAssets: { "ci-pixel": tinyPng() } });
await mkdir(outputDir, { recursive: true });
for (const file of files) {
  await mkdir(`${outputDir}/${path.dirname(file.path)}`, { recursive: true });
  await writeFile(`${outputDir}/${file.path}`, file.binary ?? file.content);
}
// Copy the Gradle wrapper into the generated project root.
// Paths resolve from this script's location, not the caller's working directory.
const wrapperRoot = fileURLToPath(new URL("../tools/gradle-wrapper/", import.meta.url));
const wrapperFiles = ["gradlew", "gradlew.bat"];
for (const file of wrapperFiles) await copyFile(path.join(wrapperRoot, file), `${outputDir}/${file}`);
await mkdir(`${outputDir}/gradle/wrapper`, { recursive: true });
for (const file of ["gradle-wrapper.properties", "gradle-wrapper.jar"]) {
  await copyFile(path.join(wrapperRoot, "gradle/wrapper", file), `${outputDir}/gradle/wrapper/${file}`);
}
console.log(`Generated ${files.length} project files plus Gradle wrapper into ${outputDir}`);
