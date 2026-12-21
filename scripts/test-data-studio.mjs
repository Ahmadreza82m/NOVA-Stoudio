import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

async function importSource(relativePath) {
  const source = await readFile(new URL(relativePath, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 }
  });
  if (compiled.diagnostics?.some(item => item.category === ts.DiagnosticCategory.Error)) {
    throw new Error(`Could not transpile ${relativePath}`);
  }
  const moduleUrl = "data:text/javascript;base64," + Buffer.from(compiled.outputText).toString("base64");
  return import(moduleUrl);
}

const rules = await importSource("../apps/studio/src/lib/dataStudioRules.ts");
const core = await importSource("../packages/project-core/src/index.ts");

// Limits must stay identical to what the project model enforces.
assert.deepEqual(rules.LIMITS, { models: 50, collectionsPerModel: 20, collectionsTotal: 500, recordsPerCollection: 200, apis: 200, providers: 50 }, "editor limits must mirror the project model limits");
assert.deepEqual(rules.FIELD_TYPES, ["string", "number", "boolean"], "supported field types");

// coerceField conversions
assert.equal(rules.coerceField("42", "number"), 42, "numeric text should convert to a number");
assert.equal(rules.coerceField(7, "number"), 7, "numbers stay numbers");
assert.equal(rules.coerceField("", "number"), null, "blank text becomes null instead of 0");
assert.equal(rules.coerceField(null, "number"), null, "null stays null");
assert.equal(rules.coerceField("abc", "number"), "abc", "non-numeric text is kept as text (never NaN)");
assert.equal(rules.coerceField(true, "boolean"), true, "booleans stay booleans");
assert.equal(rules.coerceField("true", "boolean"), true, "'true' converts to true");
assert.equal(rules.coerceField("false", "boolean"), false, "'false' converts to false");
assert.equal(rules.coerceField("yes", "boolean"), "yes", "unparseable boolean text is kept as text");
assert.equal(rules.coerceField(3, "string"), "3", "numbers stringify");
assert.equal(rules.coerceField(null, "string"), "", "null becomes an empty string");
assert.equal(rules.coerceField(false, "string"), "false", "booleans stringify");

// parseNumberInput never yields NaN, which JSON would turn into null.
assert.equal(rules.parseNumberInput(""), null, "blank input is null");
assert.equal(rules.parseNumberInput("   "), null, "whitespace input is null");
assert.equal(rules.parseNumberInput("42"), 42, "integer text parses");
assert.equal(rules.parseNumberInput("-3.5"), -3.5, "negative decimals parse");
assert.equal(rules.parseNumberInput("twelve"), "twelve", "non-numeric text stays text");
assert.ok(!Number.isNaN(rules.parseNumberInput("NaN")), "NaN must never be produced");

// Field name rules match the project model.
assert.equal(rules.isFieldNameValid(""), false, "empty names are rejected");
assert.equal(rules.isFieldNameValid("   "), false, "blank names are rejected");
assert.equal(rules.isFieldNameValid("age"), true, "normal names are accepted");
assert.equal(rules.isFieldNameValid("a".repeat(128)), true, "128 characters is allowed");
assert.equal(rules.isFieldNameValid("a".repeat(129)), false, "129 characters is rejected");

// Status panel filtering keeps store problems and drops unrelated project problems.
const issues = [
  "Data model 1 is invalid.",
  "API definition 2 is invalid.",
  "AI provider 1 is invalid.",
  "A project cannot contain more than 500 data model collections.",
  "Project name is required and must be 120 characters or fewer.",
  "A project must contain between 1 and 200 pages.",
  "Unsupported project schema version."
];
assert.deepEqual(rules.filterStoreIssues(issues), [
  "Data model 1 is invalid.",
  "API definition 2 is invalid.",
  "AI provider 1 is invalid.",
  "A project cannot contain more than 500 data model collections."
], "only data/backend store messages should be shown in Data Studio");

// End-to-end: values produced by these helpers must survive project validation.
const project = core.createEmptyProject("Data studio rules");
project.dataModels = [{
  id: "dm-1", name: "Users",
  collections: [{ id: "c-1", name: "users", records: [{
    id: "r-1",
    fields: {
      name: String(rules.coerceField(12, "string")),
      age: rules.parseNumberInput("30"),
      active: rules.coerceField("true", "boolean"),
      note: rules.coerceField("abc", "number")
    }
  }] }]
}];
project.apiDefinitions = [{ id: "api-1", name: "List", method: "GET", path: "/api/users" }];
project.aiProviders = [{ id: "ai-1", name: "Local", kind: "local", model: "llama" }];
const errors = core.validateProject(project);
assert.deepEqual(errors, [], `values built from the editor helpers must validate, got: ${errors.join(" | ")}`);
assert.equal(typeof project.dataModels[0].collections[0].records[0].fields.age, "number", "age stays a number");
assert.equal(project.dataModels[0].collections[0].records[0].fields.note, "abc", "failed numeric coercion stays text");

console.log("NOVA Data Studio rules checks passed.");
