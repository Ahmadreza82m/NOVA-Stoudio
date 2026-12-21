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
- Versioned portable project envelope (`nova-studio-project`, format version 1), with optional embedded image assets, completeness validation for new bundles and stable resource remapping on import. The original format version remains compatible with earlier projects that do not contain an assets array.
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
- Advanced visual-design capabilities beyond the current first implementation slice: full design-token system, responsive constraint engine, component variants and complete asset/font workflows.
- Logic execution: implemented and covered by `pnpm test:core` — page-scoped graphs, event/action/condition/variable/function nodes, tap-to-connect flow edges, touch dragging, node/edge selection and deletion, inspector editing, graph limits and local autosave, plus the execution runtime (`runLogicGraph`), component event binding, preview execution and the replay-backed step debugger documented in `docs/LOGIC-RUNTIME.md`. Still open: formal typed port compatibility (ports are free-form strings today) and browser runtime verification of the graph interactions.
- Automated browser/device runtime verification of IndexedDB persistence, autosave timing, interrupted saves and touch interactions.

## Added packages and build pipelines

- `packages/nova-codegen`: deterministic Kotlin/Jetpack Compose project generation from the shared project document. It emits Gradle settings/root/app build files (pinned AGP/Kotlin/Compose-compiler versions), an `AndroidManifest.xml`, a `MainActivity`, a shared Compose renderer, one screen composable per page (deduplicated names), an entry composable for the first page, and data-model/API/AI-provider Kotlin files when those stores are present.
- Data & Backend Studio stores (`dataModels`, `apiDefinitions`, `aiProviders`) are part of the shared versioned project document with bounded validation, and have a real editor surface: `apps/studio/src/DataStudio.tsx` (three tabs, add/edit/delete for models → collections → records → typed fields, endpoints and providers, live validity panel, autosave). Pure rules live in `apps/studio/src/lib/dataStudioRules.ts` so they can be tested without a browser.
- Gradle wrapper (`tools/gradle-wrapper/`) is copied into generated projects by `scripts/generate-android-project.mjs` and bundled into the studio's ZIP download.
- `.github/workflows/ci.yml`: install, typecheck, `pnpm test:core`, studio build, and a generator smoke test.
- `.github/workflows/android.yml`: generate a native Android project from `scripts/sample-nova-project.json` and build it with the generated Gradle wrapper on JDK 17 (APK/AAB, uploaded as artifacts). Local generation: `node scripts/generate-android-project.mjs scripts/sample-nova-project.json <output-dir>`.

## Verification strategy

- `pnpm test:core` runs four Node-based verification suites: `scripts/test-project-core.mjs` (project model, serialization round-trips, invalid metadata, duplicate routes and nested IDs, dangling image references, portable asset round-trips, legacy bundle compatibility, logic runtime/debugger, data/API/AI store rules and limits), `scripts/test-nova-codegen.mjs` (generated Kotlin/Gradle/manifest contents and compile-error regressions), `scripts/test-data-studio.mjs` (Data Studio pure rules) and `scripts/test-data-studio-ui.mjs` (server-rendered Data Studio through Vite's SSR pipeline, so the React render path executes without a browser).
- `pnpm typecheck` checks the workspace TypeScript projects.
- `pnpm build` runs the studio TypeScript check and production Vite build.
- Browser/device verification remains a separate required gate for IndexedDB persistence, autosave timing, interrupted saves, before-unload protection, image lifecycle, responsive layout and touch interactions. Passing static checks alone does not close this gate.

## Engineering constraints
- Use stable IDs for all editable entities.
- Version every persisted schema and provide explicit migrations before changing stored formats.
- Never silently discard unsupported project constructs.
- Keep secrets out of project JSON and source control.
- Treat generated code as deterministic output from the project model.
- Mark features as implemented only after tests verify them.
- Keep GitHub Actions / APK-AAB workflows deferred until the final build phase.


## Visual editor implementation slice

The current editor operates on the shared `NovaProject.pages` model. Each page owns an ordered component list and optional validated screen settings for background color, content padding and vertical scrolling; the browser preview reflects those settings.  components retain stable IDs, extensible `props` records, and optional nested `children`. The editor supports page creation, selection, rename and deletion (while preserving at least one page), recursive Card/Column/Row composition, recursive selection and deletion, subtree duplication with fresh IDs, sibling and cross-parent drag reordering where browser drag events are supported, preview zoom, and explicit local persistence. A collapsible layer hierarchy exposes nested elements. The inspector exposes fill/percent/fit width modes and height sizing, container child spacing, child alignment, content distribution, font weight, line height, letter spacing, italic and text-decoration controls, border width/color, opacity, shadow presets and accessibility labels; row children support fill, percentage and fit-content sizing in the browser preview. Core validation checks component identity, type, props shape, recursive child arrays and image resource references. Selecting a nested element expands its collapsed ancestors in the layer tree so the selected item remains visible. The current preview is a browser-rendered approximation for authoring feedback; it is not evidence of generated Compose fidelity. The editor includes a 100-snapshot undo/redo history with keyboard shortcuts. Component mutations apply against the latest project revision to reduce stale-state overwrites during rapid interactions. Save requests are single-flight; if the project changes during a write, the save operation persists the newer revision before reporting success. These features are implemented in source but still require browser runtime and build verification.

The preview uses a fixed-height device viewport so page-level vertical scrolling has a real boundary; the setting controls whether overflow is scrollable or clipped. Width modes are applied at the component wrapper, while the rendered control fills that wrapper to avoid double-applying percentage widths. The preview zoom is a presentation-only editor control and does not mutate the project model. New page route allocation checks existing routes before assigning a route, preventing collisions after page deletion. No Android code generation or native preview is implied by this browser preview.

Touch-oriented editing: inspector move controls reorder selected elements within their current parent, including nested children, so reordering does not depend on desktop drag-and-drop. The layer hierarchy provides direct selection and expand/collapse controls. Drag-and-drop remains browser-dependent; cross-parent drag reordering is supported in the component tree but touch drag behavior is not claimed as supported. Image components support local file selection and preview through a separate IndexedDB asset store (15 MB per image). Image assets are stored as device-local blobs during editing and embedded into `.nova.json` exports; import remaps resource IDs to avoid collisions with existing local projects. Detaching an image from a component does not delete the source asset, preserving it for later reuse. The inspector can reuse locally stored images and configure cover/contain/fill fitting. The asset library shows file size and usage counts, supports renaming, identifies missing local files, and prevents deletion while an asset is referenced. Blobs explicitly removed from the asset library are retained while the editor's undo history is active, then only those explicitly marked blobs are deleted from IndexedDB after a successful save and return from the editor; dashboard refresh does not perform a global orphan sweep, avoiding cross-tab races with in-progress uploads. The editor still does not provide design tokens, font-family selection, responsive constraints, variants, or complete navigation behavior. Undo/redo and local persistence are implemented in source but not yet runtime-tested. The phone preview remains a browser approximation rather than a native Android renderer.


## Logic Studio implementation slice

Logic Studio is integrated into the project editor. It supports page-scoped graph creation, a categorized node palette, touch-friendly node positioning, tap-to-connect source/destination flow edges, selection and removal of nodes/connections, editable node labels/types, zoom controls, structural validation feedback and automatic IndexedDB persistence. Graphs are part of the shared versioned project document and survive normal project serialization/import/export. Node execution, typed port contracts, event triggers, conditions, actions, variables/functions semantics and binding to visual components are not part of this stage.
