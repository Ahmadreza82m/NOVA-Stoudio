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
  return import("data:text/javascript;base64," + Buffer.from(compiled.outputText).toString("base64"));
}

const lib = await importSource("../apps/studio/src/lib/componentLibrary.ts");
const core = await importSource("../packages/project-core/src/index.ts");

let counter = 0;
const makeId = () => `new-${++counter}`;

const leaf = { id: "tpl-root", type: "text", props: { text: "Hello", style: { color: "#111111" } } };
const tree = {
  id: "tpl-col", type: "column", props: { gap: 8 },
  children: [
    { id: "tpl-a", type: "text", props: { text: "A" } },
    { id: "tpl-b", type: "card", props: { padding: 12 }, children: [{ id: "tpl-c", type: "button", props: { text: "Go" } }] }
  ]
};

// Limits mirror the project model.
assert.deepEqual(lib.LIBRARY_LIMITS, { entries: 100, nameLength: 80, descriptionLength: 300, templateComponents: 2000 }, "library limits must match validation");
assert.equal(lib.PROJECT_COMPONENT_LIMIT, 5000, "the element budget matches the project model");
assert.equal(lib.MAX_NESTING_DEPTH, 64, "the nesting limit matches the project model");

// instantiateComponent: fresh IDs, deep copy, no shared mutable state.
const clone = lib.instantiateComponent(tree, makeId);
assert.notEqual(clone.id, tree.id, "the clone root gets a new ID");
assert.equal(clone.children.length, 2, "children are preserved");
assert.notEqual(clone.children[0].id, tree.children[0].id, "child IDs are regenerated");
assert.notEqual(clone.children[1].children[0].id, tree.children[1].children[0].id, "nested IDs are regenerated");
assert.deepEqual(clone.props, tree.props, "props are copied by value");
assert.equal(clone.children[1].children[0].props.text, "Go", "deep content is preserved");

tree.children[0].props.text = "changed in template";
tree.children[1].children[0].props.text = "changed deep";
assert.equal(clone.children[0].props.text, "A", "mutating the template must not affect the clone");
assert.equal(clone.children[1].children[0].props.text, "Go", "deep mutation must not leak into the clone");

const plain = lib.instantiateComponent(leaf, makeId);
assert.equal(plain.children, undefined, "a leaf clone has no children array");
plain.props.style.color = "#222222";
assert.equal(leaf.props.style.color, "#111111", "nested prop objects are copied, not shared");

// countComponents / templateDepth
assert.equal(lib.countComponents(leaf), 1, "a leaf counts as one component");
assert.equal(lib.countComponents(tree), 4, "the whole tree is counted");
assert.equal(lib.templateDepth(leaf), 1, "a leaf is one level deep");
assert.equal(lib.templateDepth(tree), 3, "column → card → button is three levels");

// insertionRejection
assert.equal(lib.insertionRejection(leaf, 4999, null), null, "the last free slot is accepted");
assert.equal(lib.insertionRejection(leaf, 5000, null), "This project has reached the 5000-element limit.", "a full project is rejected");
assert.equal(lib.insertionRejection(tree, 0, null), null, "root insertion has no depth constraint");
assert.equal(lib.insertionRejection(tree, 0, 61), null, "a container at depth 61 plus a 3-level template reaches exactly 64");
assert.equal(lib.insertionRejection(tree, 0, 62), "The maximum component nesting depth is 64 levels.", "one level deeper exceeds the limit");
assert.equal(lib.insertionRejection(leaf, 4999, 63), null, "a leaf inside a deep container still fits");
assert.equal(lib.insertionRejection(leaf, 4999, 64), "The maximum component nesting depth is 64 levels.", "one level past the limit is rejected");

// sanitizeLibraryName
assert.equal(lib.sanitizeLibraryName("  Hero card  "), "Hero card", "names are trimmed");
assert.equal(lib.sanitizeLibraryName("   "), "", "blank names are empty");
assert.equal(lib.sanitizeLibraryName("x".repeat(120)).length, 80, "names are capped at 80 characters");

// createLibraryEntry
const entry = lib.createLibraryEntry("  Hero card ", tree, makeId, "2026-12-22T00:00:00.000Z", "  Reusable hero  ");
assert.equal(entry.name, "Hero card", "the stored name is sanitized");
assert.equal(entry.createdAt, "2026-12-22T00:00:00.000Z", "the timestamp is kept");
assert.equal(entry.description, "Reusable hero", "the description is trimmed");
assert.notEqual(entry.component.id, tree.id, "the stored template is a clone, not the live component");
assert.equal(lib.countComponents(entry.component), 4, "the stored template keeps its whole tree");

const longDescription = lib.createLibraryEntry("Named", leaf, makeId, "2026-12-22T00:00:00.000Z", "d".repeat(400));
assert.equal(longDescription.description.length, 300, "descriptions are capped at 300 characters");
const noDescription = lib.createLibraryEntry("Named", leaf, makeId, "2026-12-22T00:00:00.000Z", "   ");
assert.equal(noDescription.description, undefined, "a blank description is omitted");

// libraryRejection
assert.equal(lib.libraryRejection(undefined, "Hero", null), "Select a component to save.", "nothing to save without a selection");
assert.equal(lib.libraryRejection(undefined, "   ", leaf), "Give the library component a name.", "a blank name is rejected");
assert.equal(lib.libraryRejection(undefined, "Hero", leaf), null, "a valid save is accepted");
assert.equal(lib.libraryRejection([entry], "hero card", leaf), "A library component with that name already exists.", "names collide case-insensitively");
assert.equal(lib.libraryRejection([entry], "Other", leaf), null, "a different name is accepted");
const fullLibrary = Array.from({ length: 100 }, (_, index) => ({ ...entry, id: `e-${index}`, name: `Name ${index}` }));
assert.equal(lib.libraryRejection(fullLibrary, "New one", leaf), "The library can hold up to 100 components.", "the entry limit is enforced before save");

// End to end: save a template, then insert it into a real project and validate.
const project = core.createEmptyProject("Library project");
const template = { id: "tpl-live", type: "column", props: { gap: 6 }, children: [{ id: "tpl-live-child", type: "text", props: { text: "Saved" } }] };
project.componentLibrary = [lib.createLibraryEntry("Saved column", template, makeId, new Date().toISOString())];

const inserted = lib.instantiateComponent(project.componentLibrary[0].component, makeId);
project.pages[0].components.push(inserted);

const errors = core.validateProject(project);
assert.deepEqual(errors, [], `a saved and re-inserted template must validate, got: ${errors.join(" | ")}`);
assert.notEqual(inserted.id, project.componentLibrary[0].component.id, "inserting must not reuse the template ID");
assert.notEqual(inserted.children[0].id, project.componentLibrary[0].component.children[0].id, "child IDs are unique after insertion");
assert.equal(inserted.children[0].props.text, "Saved", "the inserted content matches the template");

// Inserting twice must not create duplicate IDs.
const second = lib.instantiateComponent(project.componentLibrary[0].component, makeId);
project.pages[0].components.push(second);
assert.deepEqual(core.validateProject(project), [], "inserting the same template twice must stay valid");

console.log("NOVA Component Library checks passed.");
