# NOVA Logic Runtime

The project core includes a deterministic interpreter for a deliberately limited subset of Logic Studio nodes. It does not evaluate JavaScript, expressions, or user-supplied code.

## Entry point

`runLogicGraph(graph, input)` accepts:
- `eventName`: exact event node type or `config.eventName` to trigger.
- `payload`: primitive event values, addressable as `$event.name`.
- `variables`: initial primitive project variables, addressable as `$var.name`. These are shared application data and survive page changes and project export/import.
- `routeParams`: primitive parameters for the currently opened page, addressable as `$route.name`. They are stored separately from project variables, replaced on each successful navigation, and preserved by project export/import.
- `maxSteps`: optional execution bound (1–10,000; default 1,000).

## Supported behavior

- Event nodes start a run when their type or configured eventName matches.
- Condition nodes compare `config.left` and `config.right` using `equals`, `not_equals`, `greater_than`, `less_than`, `contains`, or `truthy`. Edges leave through `true` / `then` or `false` / `else` source ports.
- Variable nodes with type `variable.set` assign `config.value` to `config.name`.
- Action nodes with type `action.set_variable` assign a variable.
- Action nodes with type `action.show_message` emit a `show_message` effect.
- Action nodes with type `action.set_component_property` emit a safe component update effect. Configure `componentId`, `property`, and `value`; supported properties are `text`, `value`, `placeholder`, `color`, `background`, `opacity`, and `fontSize`. Values can use `$event.key` or `$var.key`.
- Action nodes with type `action.function_call` invoke a project function by `functionId`. Configure `args` as an object mapping every declared parameter to a primitive literal or `$event.key` / `$var.key`; optionally set `resultVariable` to receive the returned primitive value.
- Action nodes with type `action.function_return` return a primitive value from the active function. Function graphs start with an event node matching `function.invoke`.
- Project functions are stored separately from page graphs with a stable ID, unique name, declared parameter list, optional typed `parameterSchema` definitions (`string`, `number`, or `boolean`), and a project-scoped graph. Each parameter can be required or optional and can provide a type-matched `defaultValue`. Legacy functions without a schema remain supported as required string parameters. Function-local variables are isolated; only the explicit return value and emitted effects cross the call boundary. The Function Studio parameter editor accepts JSON definitions with `name`, `type`, optional `required`, and optional `defaultValue`.
- Function calls reject missing functions, extra arguments, missing required arguments, and values that do not match declared parameter types. Optional arguments use their configured default when present. Direct or indirect recursion is blocked, and nested calls are limited to a configurable depth (default 8, hard maximum 16) and the remaining execution-step budget.
- Action nodes with type `action.navigate` emit a navigation effect. Configure `pageId` and optional `params` (a JSON object). Route parameter values can use `$event.key` or `$var.key`. The Design preview validates the destination against the current project before changing pages; parameters are stored in the dedicated route-parameter store and are available on the destination page as `$route.userId`. A new navigation replaces the previous route parameters without modifying ordinary project variables.
- After a successful page navigation, the Design preview dispatches `screen.open` on the destination page graph with `pageId` and `route` in the event payload, plus the incoming `$route.*` parameters. Lifecycle-triggered navigation is bounded to 8 transitions per dispatch to prevent navigation loops.
- The Design preview host applies component update effects to the matching component, including nested components. Logic Studio provides a component picker for the current page.
- `$event.key` and `$var.key` resolve primitive values. Other values are treated as literals when primitive.
- Logic events from every page receive the same project-level variable store. Variable assignments are persisted back into the project and are available to later events on other pages.

## Safety and current boundaries

Execution is bounded by a step limit. No dynamic code, network request, filesystem access, or Android API is invoked. Unknown actions produce warnings rather than executing. Project functions execute through the bounded graph interpreter; dynamic code execution remains unavailable. The Design preview applies navigation effects only when the destination page exists in the current project. Route parameters are primitive values stored separately from shared project variables, preventing name collisions and accidental overwrites. Navigation does not invoke Android navigation APIs or external URLs.

The current runtime host applies supported component-property effects in the Design preview. Destination page lifecycle events are dispatched after successful navigation; opening a page from the editor's page tabs does not simulate an app runtime navigation event. Project variables are limited to primitive values (text, number, boolean, or null) and are validated before project serialization. Effects do not invoke native Android APIs; device-specific behavior and a complete native runtime remain part of later phases.


## Function execution boundary

The core runtime supports project-scoped function graphs through `action.function_call` and `action.function_return`. A function receives only its declared primitive parameters as `$event.parameterName`; it starts with an empty local variable store, so its temporary assignments do not mutate caller variables. A returned primitive can be captured with the caller node's `resultVariable`. Effects emitted by a function are returned to the calling runtime. Recursion is blocked using the active function ID stack, call depth is capped, and nested work consumes the caller's remaining step budget. Function definitions are included in normal project serialization and validated for unique IDs/names, parameter names, graph shape, and graph size.

The runtime and project schema are implemented first. Logic Studio now includes a Function Studio panel to create and delete project functions, switch the graph canvas between page and function scopes, edit function names and parameter lists, and configure Call Function nodes with JSON argument mappings and an optional result variable. A new function is initialized with a `function.invoke` event connected to a return node. When previewing a function graph, the sandbox dispatches `function.invoke` and starts with an isolated local variable scope. Function authoring remains visual-graph based. Multiple return nodes can be placed on separate condition branches; the first reached return ends the function and supplies its result. Function inputs support `string`, `number`, and `boolean` schemas, required/optional flags, and type-matched defaults. Functions may declare a `string`, `number`, `boolean`, or `void` return type; mismatches emit a warning and are not assigned to the caller's result variable. Leaving the return type unset preserves legacy untyped behavior. Nested warnings are propagated to the caller; missing functions, invalid arguments, recursion, depth limits, and step exhaustion are reported without evaluating dynamic code. The execution preview includes a structured debugger timeline with node ID/label/type, incoming port, per-step variable snapshots, and warning counts. Nested function entries retain their owning function ID path, and their step numbers are offset into the caller's global execution timeline so nested calls can be distinguished and inspected without resetting the visible step counter. Selecting a timeline entry inspects the variable state captured after that node. The timeline records post-node snapshots; the separate stepwise session API below adds replay-backed pause/continue controls.


## Stepwise debugger sessions

Logic Studio can use the exported `createLogicExecutionSession`, `stepLogicExecutionSession`, `continueLogicExecutionSession`, and `resetLogicExecutionSession` APIs. A new or reset session starts in a clean Ready state with a zero step budget and an empty timeline; no node executes until Step or Continue is requested. Session creation also snapshots the graph and runtime input, so edits to the design graph or project variables after a debugging session starts cannot silently change a replay already in progress. Step advances the replay budget by one, while Continue advances until a breakpoint, completion, or the configured maximum budget. Breakpoints pause immediately after the matching node has executed (rather than before it), preserving the resulting variables and effects. The Logic Studio inspector can enable a breakpoint on any node, and the preview exposes Start debugger, Step, Continue, and Reset controls. The current implementation is replay-backed: each step deterministically re-evaluates the graph with a larger step budget. It provides deterministic step/continue behavior, but it is not a suspended interpreter frame; large graphs may incur extra work during repeated stepping. Nested function traces remain part of the underlying runtime result.
