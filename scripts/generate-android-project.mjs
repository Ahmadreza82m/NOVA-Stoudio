import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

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
const files = codegen.generateAndroidProject(project.project ?? project);
await mkdir(outputDir, { recursive: true });
for (const file of files) {
  await mkdir(`${outputDir}/${path.dirname(file.path)}`, { recursive: true });
  await writeFile(`${outputDir}/${file.path}`, file.content);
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
