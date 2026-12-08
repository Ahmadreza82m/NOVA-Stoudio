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
- Visual editor, component library and design-token system.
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

The current editor operates on the shared `NovaProject.pages` model. Each page owns an ordered component list; components retain stable IDs, typed-by-convention `type` strings, extensible `props` records, and optional nested `children`. The editor supports page creation, selection, rename and deletion (while preserving at least one page), basic component insertion and property editing, order changes, and explicit local persistence. Core validation now checks component identity, type, props shape, and recursive child arrays. The current preview is a browser-rendered approximation for authoring feedback; it is not evidence of generated Compose fidelity. Drag-and-drop, full nested-container editing, undo/redo, code generation, and automated verification remain outstanding.

The preview zoom is a presentation-only editor control and does not mutate the project model. New page route allocation checks existing routes before assigning a route, preventing collisions after page deletion. No Android code generation or native preview is implied by this browser preview.

Nested visual editing implementation: the editor traverses component trees for selection and property updates, supports child insertion into Card/Column/Row, recursively renders nested children, and supports recursive deletion and sibling reordering. Drag-and-drop, arbitrary reparenting, undo/redo, and runtime/build verification remain outstanding. The phone preview remains a browser approximation rather than a native Android renderer.
