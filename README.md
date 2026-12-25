# NOVA Studio

NOVA Studio is a mobile-first authoring environment for creating native Android applications. The studio is a web application/PWA; the intended generated deliverable is native Kotlin + Jetpack Compose, not a WebView wrapper.

## Current implementation

### Project workspace
- Create projects with an initial Android page and baseline app configuration.
- Persist project documents in browser IndexedDB on the current device.
- List, search, rename and delete saved projects.
- Import and export versioned `.nova.json` project files with validation, including embedded image binaries, completeness validation and safe asset-ID remapping on import. Deleting a project also cleans up its unshared local image blobs.
- Shared TypeScript project model with validation for metadata, Android package/version settings, page IDs/routes, resource records and component-to-image references.
- Import validation applies bounded limits to project pages, resources, component count and nesting depth, and rejects malformed version strings and invalid route characters.


### Logic Studio — visual graph foundation
- Open Logic Studio from the Visual Design Studio toolbar.
- Create page-scoped Event, Action, Condition, Variable and Function nodes.
- Arrange nodes with touch or pointer dragging; connect a source to a destination using Connect nodes mode.
- Select and edit node labels/types, remove nodes or connections, and adjust canvas zoom.
- Graph structure is stored in the shared project document and automatically saved to IndexedDB.
- Graph execution lives in the shared runtime (`runLogicGraph`): the Preview Studio binds screen-open and component events to the page's graph, runs it with steps/effects/trace, and the Logic debugger steps through sessions; a generated Android project currently exports page structure and assets, not the logic graph.

### Visual Design Studio — first implementation slice
- Open a saved project in a phone-oriented visual editor.
- Add Text, Button, Card, Column, Row, Image and Spacer components.
- Edit available content, colors, backgrounds, font size and weight, line height, letter spacing, italic/underline/strike styling, padding, radius, fill/percent/fit width modes, height, border width/color, opacity, shadow presets, accessibility labels and text alignment.
- Selecting a nested component automatically expands its collapsed ancestors in the layer hierarchy, keeping the active selection visible.
- Preview elements expose their configured accessibility label through the browser's accessible name.
- Image components can import PNG/JPEG/WebP/GIF/AVIF files up to 15 MB into a dedicated IndexedDB asset store and render them in the canvas preview; replacing or detaching assets updates local project references. Detaching an image keeps the original in the project's asset library for reuse; saved images can be assigned to other image components and their fit mode can be set to cover, contain or fill. The asset library displays file size and usage counts, supports renaming, identifies missing local files, and blocks deletion while an image is referenced. Unused image blobs remain available for reuse or Undo. When an unused image is explicitly removed from the library, its file stays available until the editor exits after a successful save; then only those explicitly removed IDs are deleted. Deleting a project cleans up its unshared referenced image blobs. Dashboard refresh does not sweep unrelated orphaned assets, avoiding cross-tab races with images whose project reference has not been saved yet.
- Configure container child spacing, child alignment and content distribution with a live preview; row children honor explicit width settings while default-width children share available space.
- Compose deeply nested Card/Column/Row layouts; add text, buttons, containers, images and spacers inside any supported container.
- Recursively render, select, edit, reorder and remove nested elements. A collapsible hierarchy panel exposes nested layers and supports direct selection from the layer tree.
- Duplicate selected components, including nested subtrees, with fresh IDs and insertion beside the original element.
- Guard component duplication against the project-wide 5000-component limit and the 64-level nesting limit.
- Reorder elements using drag-and-drop where browser drag events are supported; inspector move controls also support touch-first use.
- Manage multiple pages: add, select, rename and delete, while preserving at least one page. Configure each screen's background color, content padding and vertical scrolling inside a fixed-height phone viewport. The canvas wrapper applies fill/percent/fit sizing once, so percentage widths are not compounded by the child control.
- Enforce the project limits in the editor: 200 pages, 5000 components and 64 nesting levels, including drag-and-drop moves and subtree duplication, rather than waiting for save-time validation.
- Adjust preview zoom.
- Persistent light and dark workspace themes with a one-tap toggle in both the project dashboard and visual editor; the preference is stored locally in the browser, while the phone canvas retains the designed app screen appearance.
- Accessible interaction states: selected canvas elements expose pressed state, active pages expose current-page semantics, dashboard project menus expose menu semantics and expanded state, and save/notification messages are announced to assistive technology. The create-project surface exposes dialog semantics; mobile notifications wrap long messages within the safe viewport.
- Mobile interaction polish: horizontally scrollable component/page strips, compact narrow-screen inspector layout, safe-area spacing, larger touch targets for page/history controls, visible keyboard focus rings and reduced-motion support. These responsive and accessibility styles are implemented but still require browser/device verification.
- Undo and redo up to 100 project snapshots, with Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z shortcuts.
- Automatically save editor changes to local IndexedDB after a short idle period, with a manual Save action retained.
- Save edits to local IndexedDB and prompt a save attempt before leaving the editor.
- Warn before browser refresh, tab close or navigation while editor changes are unsaved or a save is in progress; the in-app Back action attempts a save and stays in the editor if it fails.
- Export/import portable `.nova.json` bundles with embedded image assets; bundle parsing enforces per-file and aggregate size limits and remaps imported asset IDs safely.

## Important limitations

- Theme switching changes the NOVA authoring workspace only; it does not force a theme onto the app being designed. The phone preview is a browser-rendered approximation, not an Android emulator or pixel-identical Compose renderer. The editor labels it as a browser preview. Page-level background, content padding and scrolling settings are stored in the project model for later native code generation.
- Drag-and-drop depends on browser support; touch users can reorder siblings with the inspector controls.
- Component styling and layout options are still a limited first slice. Responsive constraints, advanced layout systems, full asset-library workflows, font-family selection, component variants and full navigation behavior are not complete.
- Component edits are applied against the latest project revision to reduce stale-state overwrites during rapid interactions. Undo/redo history snapshots the latest project state. Saves are single-flight: concurrent save requests share one operation, and edits made during an in-flight save are persisted in a follow-up pass before the editor reports success. These flows and IndexedDB persistence are browser-verified: save/reload persistence, an interrupted-save failure surfaced with recovery, and single-flight follow-up saves are recorded in `docs/WORKLOG.md`.
- Browser/device runtime verification is still required for IndexedDB persistence, autosave timing, interrupted saves and touch interactions.

## Data & Backend Studio

Projects can carry a versioned data model (collections and primitive records), API definitions (method, path, name) and optional AI provider configuration (openai, anthropic, local). These stores are validated by the project model, survive project export/import, and are part of the shared project document.

**Data & Backend Studio** is the editor for those stores: open a project, then choose **Data** in the editor toolbar. It has three tabs — data models (models → collections → records → typed fields), API definitions (method, path, description) and AI providers (kind, model, optional endpoint) — with add/edit/delete, the same limits the project model enforces (50 models, 20 collections per model, 500 collections, 200 records, 200 endpoints, 50 providers), a live validity panel, and single-flight autosave to IndexedDB. Field renames commit on blur and are rejected when they would collide, and numeric input never writes `NaN` into the project.

## Native code generation

`@nova/nova-codegen` turns a validated project into a deterministic Android project: Gradle settings/root/app build files with pinned plugin versions, an `AndroidManifest.xml` (exported launcher activity, generated adaptive launcher icon, NoActionBar theme, RTL support), a `MainActivity` with offline crash diagnostics, a shared Compose renderer (`NovaElement.kt`), one `screens/<Page>.kt` composable per page with collision-safe names, an entry `NovaGeneratedApp.kt` that renders the first page directly or, for multi-page projects, a Material3 `TabRow` page switcher (all branches pad the system bars for edge-to-edge), an `ImageAssets.kt` painter lookup plus `res/drawable/*` files for every exported PNG/JPEG/WebP image (rendered with `Image`, `contentDescription` and the element's fit mode), and — when the project defines them — `DataModels.kt`, `ApiDefinitions.kt` and `AiProviders.kt`. Every generated Kotlin file declares the application namespace package.

Generated projects ship with the Gradle wrapper: `scripts/generate-android-project.mjs` copies `tools/gradle-wrapper/` into the output directory, and the studio's "Generate native project" ZIP bundles the same wrapper (with an executable `gradlew`) together with the image bytes read from the browser's asset store. The output is a starting point that reflects the project's package, version, minSdk/targetSdk and pages.

> Note: compiling the generated project requires a JDK 17+ and the Android SDK. Both are used in two verified paths: `.github/workflows/android.yml` (push-triggered, uploads signed APK/AAB artifacts) and a local proot Ubuntu container on this device (`./gradlew assembleDebug` → `BUILD SUCCESSFUL`, `app-debug.apk` verified with `apksigner`).

## Development

Requirements: Node.js 20+ and pnpm 9+.

```bash
pnpm install
pnpm dev
```

Run the dependency-light project-model verification suite after installing dependencies:

```bash
pnpm test:core
pnpm typecheck
pnpm build
```

The core suite covers project validation, versioned import/export, nested identity checks, image references, portable asset bundles and legacy bundle compatibility. These commands run on every push in GitHub Actions (13 suites, typecheck, studio build) and locally; both are green as of the latest commit.

Projects and image assets remain in the browser's IndexedDB until exported or explicitly deleted. Clearing browser site data can remove local projects; export important work regularly.

The current PWA shell, manifest and service-worker registration use root-relative paths and the `/` scope. Deploy the app at the root of its own domain (for example, a Cloudflare Pages project domain) unless a future deployment configuration explicitly adds subpath support; GitHub Pages repository subpaths are not supported by the current configuration.

## Architecture

- `apps/studio`: authoring UI.
- `packages/project-core`: versioned project document model, validation and portable project-file serialization.
- `packages/nova-codegen`: deterministic Kotlin/Jetpack Compose project generator for the shared project model.
- `docs/ARCHITECTURE.md`: product boundaries and engineering constraints.
- `docs/PHASE-2-VERIFICATION.md`: complete acceptance checklist for closing the Visual Design Studio phase.
- `docs/AGENT-HANDOFF.md`: current handoff state for continuing work.
- `docs/WORKLOG.md`: development progress log.

GitHub Actions: `.github/workflows/ci.yml` runs typecheck, the core verification suite (13 suites) and the studio build. `.github/workflows/android.yml` generates a native Android project from `scripts/sample-nova-project.json`, builds it with Gradle (APK/AAB), signs the release outputs with the repository keystore when `ANDROID_KEYSTORE_BASE64` secrets are configured (otherwise an ephemeral CI key, with a warning) and uploads them as artifacts. The generated output can also be produced locally with `node scripts/generate-android-project.mjs scripts/sample-nova-project.json <output-dir>`; the studio dashboard offers a "Generate native project" action per project that downloads a ZIP archive of the generated files.
