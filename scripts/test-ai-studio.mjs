import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

async function toDataUrl(relativePath, aliases = {}) {
  const source = await readFile(new URL(relativePath, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 }
  });
  if (compiled.diagnostics?.some(item => item.category === ts.DiagnosticCategory.Error)) {
    throw new Error(`Could not transpile ${relativePath}`);
  }
  let output = compiled.outputText;
  for (const [specifier, replacement] of Object.entries(aliases)) {
    output = output.split(JSON.stringify(specifier)).join(JSON.stringify(replacement));
  }
  return "data:text/javascript;base64," + Buffer.from(output).toString("base64");
}

const coreUrl = await toDataUrl("../packages/project-core/src/index.ts");
const core = await import(coreUrl);
// aiStudio imports the workspace package and the component-library module by path/name.
const componentLibraryUrl = await toDataUrl("../apps/studio/src/lib/componentLibrary.ts", { "@nova/project-core": coreUrl });
const ai = await import(await toDataUrl("../apps/studio/src/lib/aiStudio.ts", {
  "@nova/project-core": coreUrl,
  "./componentLibrary": componentLibraryUrl
}));

let counter = 0;
const makeId = () => `gen-${++counter}`;
const provider = (overrides = {}) => ({ id: "ai-1", name: "OpenAI", kind: "openai", model: "gpt-4o", ...overrides });
const messages = [
  { role: "system", content: "system text" },
  { role: "user", content: "user text" }
];

// --- buildAiRequest: OpenAI-compatible shape ---
{
  const plan = ai.buildAiRequest(provider(), { apiKey: " sk-test ", messages, temperature: 0.2, maxTokens: 900 });
  assert.equal(plan.url, "https://api.openai.com/v1/chat/completions", "OpenAI uses the default chat-completions endpoint");
  assert.equal(plan.method, "POST", "requests are POSTs");
  assert.equal(plan.headers.authorization, "Bearer sk-test", "the key is trimmed into a Bearer header");
  assert.equal(plan.headers["content-type"], "application/json", "JSON content type is set");
  const body = JSON.parse(plan.body);
  assert.equal(body.model, "gpt-4o", "the configured model is sent");
  assert.equal(body.temperature, 0.2, "temperature is passed through");
  assert.equal(body.max_tokens, 900, "token budget is passed through");
  assert.equal(body.messages.length, 2, "both messages are sent");
  assert.equal(body.messages[0].role, "system", "roles are preserved");
}
{
  const plan = ai.buildAiRequest(provider({ endpoint: "https://my-proxy.example/v1/chat/completions" }), { apiKey: "", messages });
  assert.equal(plan.url, "https://my-proxy.example/v1/chat/completions", "a configured endpoint overrides the default");
  assert.equal(plan.headers.authorization, undefined, "no key means no authorization header");
}
{
  const local = ai.buildAiRequest(provider({ kind: "local", model: "llama3", endpoint: "http://127.0.0.1:11434/v1/chat/completions" }), { apiKey: "", messages });
  assert.equal(local.headers.authorization, undefined, "local providers send no auth header");
  assert.equal(JSON.parse(local.body).model, "llama3", "local model name is sent");
}

// --- buildAiRequest: Anthropic shape ---
{
  const plan = ai.buildAiRequest(provider({ kind: "anthropic", model: "claude-3-5-sonnet-latest", endpoint: "" }), { apiKey: "anth-key", messages });
  assert.equal(plan.url, "https://api.anthropic.com/v1/messages", "Anthropic uses its messages endpoint");
  assert.equal(plan.headers["x-api-key"], "anth-key", "Anthropic authenticates with x-api-key");
  assert.equal(plan.headers["anthropic-version"], "2023-06-01", "the API version header is set");
  const body = JSON.parse(plan.body);
  assert.equal(body.system, "system text", "the system prompt is a top-level field");
  assert.deepEqual(body.messages, [{ role: "user", content: "user text" }], "conversation messages exclude the system role");
  assert.equal(body.model, "claude-3-5-sonnet-latest", "the Anthropic model is sent");
}

// --- requestRejection: fail before any network call ---
{
  assert.equal(ai.requestRejection(undefined, "key", "build a screen"), "Choose an AI provider first.");
  assert.equal(ai.requestRejection(provider({ model: " " }), "key", "build"), "This provider has no model configured.");
  assert.equal(ai.requestRejection(provider({ kind: "local", endpoint: "" }), "", "build"), "This provider needs an endpoint URL (openai-compatible or local).");
  assert.equal(ai.requestRejection(provider(), "", "build"), "Enter an API key for this provider.");
  assert.equal(ai.requestRejection(provider({ kind: "local", endpoint: "http://localhost:1234/v1" }), "", "build"), null, "local providers need no key");
  assert.equal(ai.requestRejection(provider(), "key", "   "), "Describe what you want to build.");
  assert.equal(ai.requestRejection(provider(), "key", "x".repeat(ai.AI_GENERATION_LIMITS.promptLength + 1)), `Keep the request under ${ai.AI_GENERATION_LIMITS.promptLength} characters.`);
  assert.equal(ai.requestRejection(provider(), "key", "build a login screen"), null, "a valid request is accepted");
}

// --- extractJson ---
{
  assert.deepEqual(ai.extractJson('{"components":[]}'), { components: [] }, "a bare object parses");
  assert.deepEqual(ai.extractJson('```json\n{"components":[]}\n```'), { components: [] }, "a fenced object parses");
  assert.deepEqual(ai.extractJson('Here you go:\n{"components":[{"type":"text"}]}\nHope it helps!'), { components: [{ type: "text" }] }, "prose around the JSON is tolerated");
  assert.deepEqual(ai.extractJson('{"a":"}"}'), { a: "}" }, "braces inside strings do not close the object");
  assert.equal(ai.extractJson(""), "The provider returned an empty reply.", "an empty reply is an error");
  assert.equal(ai.extractJson("no json here"), "The reply contained no JSON.", "missing JSON is an error");
  assert.equal(ai.extractJson('{"broken":'), "The reply's JSON was cut off before it closed.", "a truncated reply is an error");
  assert.equal(ai.extractJson('{"a":}'), "The reply contained malformed JSON.", "invalid JSON is an error");
  assert.deepEqual(ai.extractJson("[1,2,3]"), [1, 2, 3], "a top-level array is returned as parsed JSON (parseGeneration decides whether it is usable)");
}

// --- parseGeneration: normalisation and budgets ---
{
  const parsed = ai.parseGeneration('{"components":[{"type":"text","props":{"text":"Hi"}},{"type":"column","props":{},"children":[{"type":"button","props":{"text":"Go"}}]}]}', makeId);
  assert.ok(!("error" in parsed), `valid JSON should parse, got ${JSON.stringify(parsed)}`);
  assert.equal(parsed.components.length, 2, "top-level components are kept");
  assert.equal(parsed.components[0].type, "text", "types are preserved");
  assert.equal(parsed.components[0].props.text, "Hi", "props are preserved");
  assert.equal(parsed.components[1].children.length, 1, "children are preserved");
  assert.deepEqual(parsed.warnings, [], "a clean reply has no warnings");
  assert.notEqual(parsed.components[0].id, "text", "every node receives a fresh ID");
  assert.ok(parsed.components.every(item => item.id.startsWith("gen-")), "IDs come from the provided generator");
}
{
  const parsed = ai.parseGeneration('{"components":[{"type":"marquee","props":{}},{"type":"text","props":"not-an-object"},{"type":"card","props":{},"children":[{"type":"text","props":{}}]}]}', makeId);
  assert.deepEqual(parsed.components.map(item => item.type), ["text", "card"], "unknown types are dropped, valid ones survive");
  assert.ok(parsed.warnings.some(message => message.includes("unknown component type")), "dropping an unknown type is reported");
  assert.deepEqual(parsed.components[0].props, {}, "non-object props are replaced with an empty object");
  assert.ok(parsed.warnings.some(message => message.includes("properties were not an object")), "the props replacement is reported");
}
{
  // Build a chain deeper than the 64-level budget.
  let deepest = { type: "text", props: {} };
  for (let index = 0; index < 70; index += 1) deepest = { type: "column", props: {}, children: [deepest] };
  const parsed = ai.parseGeneration(JSON.stringify({ components: [deepest] }), makeId);
  assert.ok(!("error" in parsed), "an over-deep reply still parses");
  assert.ok(parsed.warnings.some(message => message.includes("deeper than 64 levels")), "the depth budget is enforced and reported");
  const depthOf = node => 1 + (node.children?.length ? depthOf(node.children[0]) : 0);
  assert.ok(depthOf(parsed.components[0]) <= 64, "the kept tree fits within 64 levels");
}
{
  const parsed = ai.parseGeneration('{"components":[]}', makeId);
  assert.ok("error" in parsed, "an empty components array is an error, not an empty success");
  assert.equal(ai.parseGeneration("I cannot help with that.", makeId).error, "The reply contained no JSON.", "a refusal without JSON is reported honestly");
  assert.equal(ai.parseGeneration('{"foo":1}', makeId).error, "The reply did not contain a components array.", "JSON without a components array is reported");
  const listShape = ai.parseGeneration('[{"type":"text","props":{}}]', makeId);
  assert.ok(!("error" in listShape), "a bare array of components is accepted");
}

// --- readAssistantReply ---
{
  assert.equal(ai.readAssistantReply({ choices: [{ message: { content: "hello" } }] }), "hello", "OpenAI chat-completions shape is read");
  assert.equal(ai.readAssistantReply({ content: [{ type: "text", text: "hi " }, { type: "text", text: "there" }] }), "hi there", "Anthropic content blocks are joined");
  assert.equal(ai.readAssistantReply({ choices: [] }), null, "an empty choices array yields no reply");
  assert.equal(ai.readAssistantReply({}), null, "an unrelated payload yields no reply");
  assert.equal(ai.readAssistantReply(null), null, "a null payload yields no reply");
}

// --- describeAiFailure ---
{
  assert.ok(ai.describeAiFailure(401, "").includes("rejected the API key"), "401 explains the key");
  assert.ok(ai.describeAiFailure(403, "").includes("rejected the API key"), "403 explains the key");
  assert.ok(ai.describeAiFailure(404, "").includes("404"), "404 points at the endpoint");
  assert.ok(ai.describeAiFailure(429, "").includes("rate-limited"), "429 explains rate limiting");
  assert.ok(ai.describeAiFailure(503, "").includes("503"), "5xx statuses are named");
  assert.ok(ai.describeAiFailure(null, "").includes("could not be reached"), "a network failure is distinguished from an HTTP error");
  const withBody = ai.describeAiFailure(400, '{"error":"bad request"}');
  assert.ok(withBody.includes("400") && withBody.includes("bad request"), "other statuses include a short body snippet");
  assert.ok(withBody.length < 300, "the snippet stays short");
}

// --- prompts ---
{
  const project = core.createEmptyProject("Prompt project");
  project.pages.push({ id: "p2", name: "Details", route: "/details", components: [] });
  const system = ai.buildSystemPrompt();
  assert.ok(system.includes('"components"'), "the system prompt describes the JSON shape");
  assert.ok(system.includes("spacer"), "the system prompt lists the allowed types");
  assert.ok(!system.includes("```"), "the system prompt does not invite code fences");
  const user = ai.buildUserPrompt(project, "Details", "  a settings screen  ");
  assert.ok(user.includes("Prompt project"), "the project name is included");
  assert.ok(user.includes("Home, Details"), "all screens are listed");
  assert.ok(user.includes("Target screen: Details"), "the target screen is named");
  assert.ok(user.includes("a settings screen"), "the request text is included");
  assert.ok(user.includes("Logic graphs defined: no"), "the logic state is reported honestly");
}

// --- insertion budget ---
{
  assert.equal(ai.insertionPlanRejection(4999, 1), null, "the last free slot is accepted");
  assert.equal(ai.insertionPlanRejection(5000, 1), "This project has reached the 5000-element limit.", "a full project is rejected");
  assert.equal(ai.insertionPlanRejection(0, ai.LIBRARY_TEMPLATE_LIMIT + 1), "The generated result is too large to insert at once.", "oversized payloads are rejected");
  assert.equal(ai.AI_GENERATION_LIMITS.components, 500, "generation itself is capped well below the insert budget");
  assert.equal(ai.countGenerated([{ id: "a", type: "text", props: {}, children: [{ id: "b", type: "text", props: {} }] }]), 2, "counts include nested children");
}

// --- end to end: parse → clone → insert → validate ---
{
  const project = core.createEmptyProject("AI end to end");
  const parsed = ai.parseGeneration('{"components":[{"type":"column","props":{"gap":8},"children":[{"type":"text","props":{"text":"Welcome"}},{"type":"button","props":{"text":"Continue"}}]}]}', makeId);
  assert.ok(!("error" in parsed), "the payload parses");
  const clones = parsed.components.map(component => ({ ...structuredClone(component) }));
  project.pages[0].components.push(...clones);
  const errors = core.validateProject(project);
  assert.deepEqual(errors, [], `generated components must produce a valid project, got: ${errors.join(" | ")}`);
  assert.equal(ai.countGenerated(project.pages[0].components), 3, "the inserted tree counts three elements");
}

console.log("NOVA AI Studio checks passed.");
