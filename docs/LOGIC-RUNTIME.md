# NOVA Logic Runtime

The project core includes a deterministic interpreter for a deliberately limited subset of Logic Studio nodes. It does not evaluate JavaScript, expressions, or user-supplied code.

## Entry point

`runLogicGraph(graph, input)` accepts:
- `eventName`: exact event node type or `config.eventName` to trigger.
- `payload`: primitive event values, addressable as `$event.name`.
- `variables`: initial primitive variables, addressable as `$var.name`.
- `maxSteps`: optional execution bound (1–10,000; default 1,000).

## Supported behavior

- Event nodes start a run when their type or configured eventName matches.
- Condition nodes compare `config.left` and `config.right` using `equals`, `not_equals`, `greater_than`, `less_than`, `contains`, or `truthy`. Edges leave through `true` / `then` or `false` / `else` source ports.
- Variable nodes with type `variable.set` assign `config.value` to `config.name`.
- Action nodes with type `action.set_variable` assign a variable.
- Action nodes with type `action.show_message` emit a `show_message` effect. The host UI is responsible for presenting that effect.
- `$event.key` and `$var.key` resolve primitive values. Other values are treated as literals when primitive.

## Safety and current boundaries

Execution is bounded by a step limit. No dynamic code, network request, filesystem access, or Android API is invoked. Custom functions and unknown actions produce warnings rather than executing. The current editor does not yet expose a complete runtime preview/effect host; that integration and UI component bindings remain follow-up work in Phase 3.2–3.4.
