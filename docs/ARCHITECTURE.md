# NOVA Studio — Architecture

## Product boundary
NOVA Studio is the authoring environment. The Android application produced by it is a separate native deliverable. The final app must not be a WebView wrapper.

## Source of truth
All editors read and write a versioned project document owned by `packages/project-core`. The project document is the single source of truth for UI, logic, data, navigation and resources.

## Current vertical slice
Implemented:
- React/Vite studio shell and responsive project dashboard.
- Create, list, search, rename and delete project documents.
- IndexedDB persistence scoped to the current browser/device.
- Versioned portable project envelope (`nova-studio-project`, format version 1).
- Import/export with structural validation.
- Core validation for project metadata, Android package/version settings, page identity/routes and resource records.

Important limitation: local browser storage is not cloud sync. Users should export backups before clearing browser site data or changing browsers/devices.

## Planned pipeline
1. Authoring UI edits the project document.
2. Core validation checks schema, references and platform constraints.
3. A deterministic generator translates supported project constructs into Kotlin and Jetpack Compose.
4. Android Gradle Plugin builds the generated project in a controlled environment.
5. The user receives APK/AAB artifacts and a build report.

## Not implemented yet
- Full visual editor, complete component library and design-token system.
- Logic graph editor and execution semantics.
- Data/backend connectors.
- Asset manager and advanced navigation editor.
- Kotlin/Compose generator and Android runtime template.
- Preview, automated product tests and Android build pipeline.

## Engineering constraints
- Use stable IDs for all editable entities.
- Version every persisted schema and provide explicit migrations before changing stored formats.
- Never silently discard unsupported project constructs.
- Keep secrets out of project JSON and source control.
- Treat generated code as deterministic output from the project model.
- Mark features as implemented only after tests verify them.
- Keep GitHub Actions / APK-AAB workflows deferred until the final build phase.


## Visual editor implementation slice

The current editor operates on the shared `NovaProject.pages` model. Each page owns an ordered component list; components retain stable IDs, typed-by-convention `type` strings, extensible `props` records, and optional nested `children`. The editor supports page creation, selection, rename and deletion (while preserving at least one page), basic component insertion and property editing, recursive nested Card/Column/Row composition, recursive selection and deletion, sibling reordering, drag-and-drop reordering where browser drag events are supported, preview zoom, and explicit local persistence. The inspector exposes width and height sizing, container child spacing, child alignment, and content distribution; these properties are reflected in the browser preview. Core validation checks component identity, type, props shape, and recursive child arrays. The current preview is a browser-rendered approximation for authoring feedback; it is not evidence of generated Compose fidelity. The editor also includes a 100-snapshot undo/redo history and keyboard shortcuts. These features are implemented in source but still require browser runtime and build verification.

The preview zoom is a presentation-only editor control and does not mutate the project model. New page route allocation checks existing routes before assigning a route, preventing collisions after page deletion. No Android code generation or native preview is implied by this browser preview.

Touch-oriented editing: inspector move controls reorder selected elements within their current parent, including nested children, so reordering does not depend on desktop drag-and-drop. The inspector reports sibling boundaries correctly for nested selections, and element counts include descendants. Drag-and-drop remains browser-dependent; arbitrary cross-parent reparenting is not yet supported. Undo/redo and local persistence are implemented in source but not yet runtime-tested. The phone preview remains a browser approximation rather than a native Android renderer.
