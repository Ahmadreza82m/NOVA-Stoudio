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

const core = await import(await toDataUrl("../packages/project-core/src/index.ts"));
const debuggerUi = await import(await toDataUrl("../apps/studio/src/lib/logicDebugger.ts", {
  "@nova/project-core": await toDataUrl("../packages/project-core/src/index.ts")
}));

// A small graph: event.screen_open -> action.show_message -> action.navigate,
// with a breakpoint on the middle node so pausing happens mid-execution.
const graph = {
  id: "graph-1",
  nodes: [
    { id: "n-event", kind: "event", type: "event.screen_open", position: { x: 0, y: 0 }, config: {}, label: "Screen opened" },
    { id: "n-msg", kind: "action", type: "action.show_message", position: { x: 240, y: 0 }, config: { message: "hi", breakpoint: true }, label: "Show message" },
    { id: "n-go", kind: "action", type: "action.navigate", position: { x: 480, y: 0 }, config: { pageId: "page-2" }, label: "Navigate" }
  ],
  edges: [
    { id: "e-1", sourceNodeId: "n-event", targetNodeId: "n-msg", sourcePort: "next", targetPort: "input" },
    { id: "e-2", sourceNodeId: "n-msg", targetNodeId: "n-go", sourcePort: "next", targetPort: "input" }
  ]
};

// --- The bug this module exists for: a fresh session must be steppable. ---
{
  const session = core.createLogicExecutionSession(graph, { eventName: "event.screen_open", payload: {} });
  assert.equal(session.result.status, "stopped", "a new session reports stopped because nothing has run yet");
  assert.equal(session.stepBudget, 0, "a new session has an empty budget");
  const controls = debuggerUi.debuggerControlState(session);
  assert.equal(controls.stepDisabled, false, "Step must be enabled on a fresh session (regression: it used to be disabled forever)");
  assert.equal(controls.continueDisabled, false, "Continue must be enabled on a fresh session");
  assert.equal(controls.label, "Ready · no nodes executed", "the status line reports the unexecuted session");
}

// --- Stepping really advances and the state follows the session. ---
{
  let session = core.createLogicExecutionSession(graph, { eventName: "event.screen_open", payload: {} }, ["n-msg"]);
  session = core.stepLogicExecutionSession(session);
  assert.equal(session.stepBudget, 1, "one step advances the budget by one");
  const mid = debuggerUi.debuggerControlState(session);
  assert.equal(mid.stepDisabled, false, "mid-execution the session can still be stepped");
  assert.equal(mid.continueDisabled, false, "mid-execution the session can still be continued");
  assert.equal(mid.label, "Step-by-step session", "a partial replay is reported as a step-by-step session, not as a limit");
  session = core.stepLogicExecutionSession(session);
  const paused = debuggerUi.debuggerControlState(session);
  assert.equal(session.paused, true, "stepping onto a breakpoint node pauses the session");
  assert.equal(session.result.status, "limit_reached", "a mid-graph pause has not finished the run yet");
  assert.equal(paused.stepDisabled, true, "a paused session cannot be stepped");
  assert.equal(paused.continueDisabled, false, "a paused session can be continued past the breakpoint");
  assert.equal(paused.label, "Paused at breakpoint", "the status line reports the pause");
  session = core.continueLogicExecutionSession(session);
  const done = debuggerUi.debuggerControlState(session);
  assert.equal(session.result.status, "completed", "continue finishes the graph");
  assert.equal(session.paused, false, "finishing clears the pause");
  assert.equal(done.stepDisabled, true, "a completed session cannot be stepped further");
  assert.equal(done.continueDisabled, true, "a completed session cannot be continued");
  assert.equal(done.label, "Execution completed", "the status line reports completion");
}

// --- A run that never matched an event ends and must not look steppable ---
{
  let session = core.createLogicExecutionSession(graph, { eventName: "event.other", payload: {} });
  session = core.stepLogicExecutionSession(session);
  assert.equal(session.result.status, "stopped", "an unmatched event stops the run");
  const controls = debuggerUi.debuggerControlState(session);
  assert.equal(controls.stepDisabled, true, "a finished run cannot be stepped");
  assert.equal(controls.label, "Execution stopped", "the status line reports the stop honestly");
}

// --- Exhausted budget ---
{
  const capped = core.createLogicExecutionSession(graph, { eventName: "event.screen_open", payload: {}, maxSteps: 1 });
  const stepped = core.stepLogicExecutionSession(capped);
  const controls = debuggerUi.debuggerControlState(stepped);
  assert.equal(controls.stepDisabled, true, "an exhausted budget disables stepping");
  assert.equal(controls.continueDisabled, true, "an exhausted budget disables continuing");
  assert.equal(controls.label, "Execution limit reached · Reset to run again", "hitting the configured maximum is named as such");
}

// --- Reset returns to the steppable start ---
{
  let session = core.createLogicExecutionSession(graph, { eventName: "event.screen_open", payload: {} });
  session = core.continueLogicExecutionSession(session);
  assert.equal(debuggerUi.debuggerControlState(session).continueDisabled, true, "finished before reset");
  session = core.resetLogicExecutionSession(session);
  const controls = debuggerUi.debuggerControlState(session);
  assert.equal(controls.stepDisabled, false, "reset makes the session steppable again");
  assert.equal(controls.continueDisabled, false, "reset makes the session continuable again");
  assert.equal(controls.label, "Ready · no nodes executed", "reset clears the status line");
}

console.log("NOVA Logic debugger controls checks passed.");
