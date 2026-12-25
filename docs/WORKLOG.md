# NOVA Studio — Worklog

## 2026-12-19 — Phase 4 stores, codegen package, CI workflows, VisualEditor JSX repair

- Fixed TypeScript compile errors in `packages/project-core/src/index.ts` (function parameter schema validation, function call argument typing).
- Fixed function call argument handling so arguments without a parameter schema are type-checked from the provided values, and missing required parameters produce a warning.
- Added Data & Backend Studio stores to the project model: `dataModels` (collections and primitive records), `apiDefinitions`, `aiProviders`, with bounded validation; covered by new tests in `scripts/test-project-core.mjs`.
- Repaired the syntactically broken inspector JSX block in `apps/studio/src/VisualEditor.tsx`.
- Added `@nova/nova-codegen` (`packages/nova-codegen`): deterministic Kotlin/Jetpack Compose project generation (Gradle files, manifest, MainActivity, NovaElement renderer, first-page element emission). New test suite `scripts/test-nova-codegen.mjs`; `pnpm test:core` runs both suites.
- Added "Generate native project" to the project card menu (ZIP download via jszip) and wired `@nova/nova-codegen` and `jszip` into `apps/studio`.
- Added `.github/workflows/ci.yml` and `.github/workflows/android.yml`; added `scripts/generate-android-project.mjs` and `scripts/sample-nova-project.json`.
- Aligned two contradictory debugger test assertions with the documented semantics (Continue stops at a breakpoint; snapshot execution runs the full graph).
- Updated `README.md` and `docs/ARCHITECTURE.md`; created `docs/AGENT-HANDOFF.md`.

## 2026-12-19 (earlier) — debugger breakpoint ownership work

- Scoped nested breakpoints to the owning function graph, handled reused node IDs across function graphs, preserved function paths in debugger timelines, and reconciled the stepwise session tests.

## 2026-12-18 and earlier

- Phase 1–3 implementation, logic runtime, debugger sessions, Visual Design Studio first slice, project import/export, image asset store, undo/redo.

## 2026-12-19 — resumed session: finish Phase 9 code generator (step 3 of handoff)

Resumed from `703e5f1` with four files left modified but uncommitted (per-page Kotlin emission, data/API/AI emission, Gradle wrapper copy). Verified the real repository state before touching anything, then completed and hardened that work:

- Fixed `scripts/generate-android-project.mjs`: wrapper copy used `../tools/...` relative to the caller's CWD and failed with ENOENT; it now resolves from the script's own location (`fileURLToPath(import.meta.url)`).
- Fixed real compile errors in the generated Kotlin:
  - `renderNovaComponents` was declared in `NovaGeneratedApp.kt` **and** in every `screens/*.kt` (redeclaration in one package). It now lives once in `NovaElement.kt`.
  - `NovaGeneratedApp.kt`, `DataModels.kt`, `ApiDefinitions.kt` and `AiProviders.kt` had no `package` statement while `MainActivity.kt` did — unresolved symbols. All Kotlin files now declare the application namespace package.
  - `package com.example.novaapp;` used a semicolon (invalid Kotlin) in `MainActivity.kt` and screen files — removed.
  - `Button(onClick = { }, label)` passed the label as the positional `modifier` parameter — now `Button(onClick = {}) { Text(label) }`.
  - `-> Box` and `-> Spacer` referenced composables without invoking them ("function invocation expected") — now `Box { }` and `Spacer(modifier = Modifier)`, with the `Modifier` import added and `Spacer` moved to `androidx.compose.foundation.layout`.
- Fixed Gradle/manifest defects that would fail a real build:
  - `id("androidx.compose.compiler.plugin")` is not a valid plugin id → replaced with `org.jetbrains.kotlin.plugin.compose`; root build now pins AGP 8.6.1, Kotlin 2.0.21 and the matching Compose compiler plugin with `apply false`.
  - `settings.gradle.kts` now includes `gradlePluginPortal()`; the root `allprojects { repositories }` block (conflicting with `dependencyResolutionManagement`) was removed.
  - Manifest referenced `@mipmap/ic_launcher` with no generated icon (AAPT failure) — removed; launcher activity now declares `android:exported="true"` (required for targetSdk 31+).
- Page naming: added `sanitizeKotlinName` + `uniquePageName` with a reserved-name set (`MainActivity`, `NovaElement`, `NovaGeneratedApp`, renderer helpers, …) so duplicate page names generate distinct `screens/<Name>.kt` files and unique composables instead of overwriting each other.
- `NovaGeneratedApp()` now calls `HomeScreen()` (first page's composable) instead of duplicating the first page's element list.
- Studio ZIP download now bundles the Gradle wrapper (`apps/studio/public/gradle-wrapper/`, `gradlew` marked 0755) so downloaded projects build with `./gradlew`.
- Dashboard "PLATFORM STATUS" no longer claims the Kotlin generator is "Planned"; it now reports Active.
- `.github/workflows/android.yml`: was missing a JDK (AGP requires17) and used a global `gradle` instead of the generated wrapper — now installs Temurin 17, runs `./gradlew` inside the generated project, runs `pnpm test:core` first, and uploads APK/AAB artifacts. `.github/workflows/ci.yml` gained a generator smoke-test step.
- Extended `scripts/test-nova-codegen.mjs` with regression assertions for every defect above (package statements, no semicolons, exactly one `renderNovaComponents` declaration, `android:exported`, no missing icon reference, pinned plugin versions, unique screen function names, duplicate page names producing distinct files).

Verification run in this session:
- `pnpm with 12.29.0 -r typecheck` — passes (all 3 workspace packages).
- `pnpm with 12.29.0 test:core` — "NOVA Project Core checks passed", "NOVA Codegen checks passed".
- `pnpm with 12.29.0 build` — Vite production build succeeds (1586 modules).
- `node scripts/generate-android-project.mjs scripts/sample-nova-project.json <dir>` — generates 12 project files + Gradle wrapper (4 wrapper files) with no errors.

Not executed (stated explicitly): compiling the generated project (no JDK/Gradle/Android SDK on this host), the GitHub Actions workflows (no runner here), and browser/Android runtime verification of the studio UI (no browser/device available in this session).

## 2026-12-21 — Data & Backend Studio editor (Phase 4 UI gap)

- Added `apps/studio/src/DataStudio.tsx`: a real editor for the `dataModels`, `apiDefinitions` and `aiProviders` stores, opened from the Visual Design Studio toolbar (**Data** button, which saves first, exactly like the Logic button).
  - Three tabs (Data models / API / AI providers) with counts, add and delete for every level: model → collection → record → typed field; endpoint (name, method, path, description); provider (name, kind, model, endpoint).
  - Enforces the project model's limits before they can break save/export: 50 models, 20 collections per model, 500 collections total, 200 records per collection, 200 endpoints, 50 providers, field names 1–128 characters, paths starting with “/”.
  - Live status panel runs `validateProject` and shows only the store-related messages, plus single-flight 700 ms autosave and an explicit Save button.
  - Dark-theme and responsive styles added to `styles.css` (`data-*` classes).
- Extracted the pure logic into `apps/studio/src/lib/dataStudioRules.ts` (`LIMITS`, `FIELD_TYPES`, `coerceField`, `parseNumberInput`, `isFieldNameValid`, `filterStoreIssues`) so it is testable without a browser.
- Fixed two real data-loss bugs found while writing it:
  - A field rename to a blank, oversized or already-used name silently merged/dropped fields — renames now commit on blur/Enter through `FieldNameInput` and are rejected (draft reverts) when invalid.
  - Numeric input used `Number(raw)`, which yields `NaN` for bad text and serialises to `null` in JSON — `parseNumberInput` keeps unparseable text as text, and `coerceField` keeps the original value when a type change cannot be represented, so the type selector flips back instead of lying.
- Added `scripts/test-data-studio.mjs` (rules and limits, plus an end-to-end check that helper-built values pass `validateProject`) and `scripts/test-data-studio-ui.mjs` (server-renders `DataStudio` through Vite's SSR pipeline and asserts real markup, valid/invalid status, and empty states — no browser required). `pnpm test:core` now runs four suites.
- Strengthened `scripts/test-project-core.mjs` with store-limit and field-rule cases: >50 models, >20 collections in a model, >500 collections total, >200 records, >200 endpoints, >50 providers, relative API path, blank model name, blank AI model name.
- Corrected stale documentation claims in `docs/ARCHITECTURE.md` (the logic graph does execute — runtime, preview and debugger are implemented; and the data stores now have an editor surface), and replaced the dashboard rail labels that advertised studios as "coming in a later phase" with accurate descriptions.

Verification run in this session:
- `pnpm with 12.29.0 -r typecheck` — passes for all 3 workspace packages.
- `pnpm with 12.29.0 test:core` — all four suites: "NOVA Project Core checks passed", "NOVA Codegen checks passed", "NOVA Data Studio rules checks passed", "NOVA Data Studio render checks passed".
- `pnpm with 12.29.0 build` — Vite production build succeeds (1588 modules).

Not executed (stated explicitly): interaction in a real browser (clicks, autosave timing, IndexedDB writes, touch), the GitHub Actions workflows, and compilation of the generated Android project (no JDK/Android SDK on this host).

## 2026-12-22 — Browser runtime verification (part 1) + Data Studio race fix

Real browser runs against the production build served at `http://127.0.0.1:4173/` (in-app Chromium WebView), driving the UI through the browser automation tools.

### Data & Backend Studio — verified working
- Project creation, open, and persistence across a full page reload (IndexedDB `nova-studio`).
- Data Studio opens from the editor toolbar with no console errors; three tabs render with live counts.
- Model → collection → record → field creation through the UI; inspector fields (name, type, value) edit correctly.
- **Race bug found by reading IndexedDB state**: renaming a field and writing its value in the same tick produced `{ age: "", field_1: 42 }` — a phantom field created by a write carrying a stale key.
  - Fix: `writeFieldValue` discards writes to unknown keys (fields are only created through `addFieldToRecord`); renames go through `renameFieldKey`, which rejects blank/oversized/colliding names; `renameField` validates against the rendered state instead of reading back from deferred `setState` updaters.
  - Verified after the fix in the browser: rename applied (`field_1 → score`), the stale-key write was dropped (no phantom field), a normal write applied (`score: 43`), and a colliding rename (`score → age`) was rejected without merging or dropping fields.
- API tab: endpoint creation, method/path/description editing, inline warning for a path without a leading `/`, and the status panel showing the exact message `API definition 1 is invalid.`; restoring `/api/users` cleared it.
- AI tab: provider creation, `kind`/`model` editing; `gpt-4o` and the endpoint definition persisted to IndexedDB after Save.

### Design & Logic studios — verified working
- Adding a `Text` component, editing its text, **Undo** (text reverted) and **Redo** (text reapplied), Save, then a full reload: `NOVA browser test` was still present in IndexedDB and in the layer tree.
- Logic Studio opens from the toolbar with its node palette, graph selector, connect mode, inspector and runtime sandbox; the empty-graph state renders correctly.
- Label fix: the back button in Logic Studio and Data Studio was labelled "Back to projects" but actually returns to the Design editor — both now read "Back to design editor".
- One `MutationObserver` console error was observed once on the first project open; it did not reproduce in three subsequent attempts, and no project source uses `MutationObserver` (the only occurrence in the bundle is Vite's modulepreload polyfill observing `document`). Recorded as a tooling/environment artefact, not a product defect.

### Not verified (blocked by the environment)
- Connecting nodes on the logic canvas and running a graph in the browser: the in-app browser stopped rendering (screenshots returned blank frames while the DOM still had content) and pointer events stopped reaching the page (a click listener on `document` recorded zero events). Reloads and new tabs did not restore it, so interaction testing was stopped rather than faked.
- Logic graph execution, the debugger UI, the native-project ZIP download and the native preview interactions remain unverified in a browser.

Verification run in this session: `pnpm with 12.29.0 -r typecheck` (3 packages), `pnpm with 12.29.0 test:core` (four suites), `pnpm with 12.29.0 build` (1588 modules) — all pass.

## 2026-12-22 — Code Studio, Component Library, Preview Studio (phases 8, 5, 7)

### Phase 8 — Code Generator Studio (UI over the existing generator)
- Extracted the ZIP/download/copy helpers shared by the dashboard and the new studio into `apps/studio/src/lib/nativeExport.ts` (`buildNativeProjectZip`, `nativeZipFileName`, `downloadBlob`, `copyText`); `App.tsx` now uses them instead of its own copy, so there is exactly one ZIP implementation.
- New `apps/studio/src/CodeStudio.tsx`: file tree of the real `generateAndroidProject` output (paths, counts of Kotlin sources / Gradle scripts / screen composables / validation issues), a searchable source viewer with line numbers, copy-file and ZIP actions, and the validation panel showing the project's real `validateProject` messages.
- Wired into `App.tsx` (`activeStudio` gains `"code"`) and the Visual editor toolbar ("Code", save-then-open like Logic/Data). `code-*` styles added, including dark theme and responsive rules.
- Test: `scripts/test-code-studio-ui.mjs` — SSR render checks file list, default file content, line numbers, counts (8 files / 4 Kotlin / 3 Gradle / 1 screen), the exact `API definition 1 is invalid.` message for a broken project, and that `nativeExport` exposes the shared ZIP helpers.

### Phase 5 — Component Library (saved reusable components)
- Model: `NovaProject.componentLibrary?: NovaLibraryComponent[]` plus `validateComponentLibraryStore` in `packages/project-core` — entry count ≤ 100, unique IDs, unique names (case/space-insensitive), name ≤ 80, description ≤ 300, timestamps, template trees validated to depth 64 and 2000 components, image `assetId` references collected into the project's asset-reference set so a template pointing at a deleted image fails validation. Projects without a library stay valid and export/import round-trips.
- Pure logic: `apps/studio/src/lib/componentLibrary.ts` — `instantiateComponent` (deep clone with fresh IDs; the test caught a shallow-copy bug where nested prop objects were shared with the saved template), `countComponents`, `templateDepth`, `insertionRejection` (5000-element budget and 64-level depth), `libraryRejection`, `createLibraryEntry`.
- UI: a "My library" panel in the Visual editor — save the selected element under a name, insert a saved template (into the selected container when one is selected), delete, with honest empty/disabled states and inline notices for limit, duplicate-name and no-selection rejections.
- Tests: `scripts/test-component-library.mjs` (limits, clone isolation, insertion rejection, save/insert end-to-end through `validateProject`) and `scripts/test-visual-editor-ui.mjs` (SSR render of the library panel, toolbar wiring, empty state).

### Phase 7 — Preview Studio (interactive runtime)
- New `apps/studio/src/lib/previewRuntime.ts` — a pure `runPreviewEvent(project, {pageId, eventName, payload})` that runs the same logic runtime as the editor: applies `set_component_property` (deep), `show_message`, `variables` and `routeParams`, follows `navigate` into the destination screen's `screen.open` graph, and stops at 12 page transitions with an explicit warning. Building it exposed and fixed a real ordering bug: the destination screen's effects were computed but discarded before being applied.
- New `apps/studio/src/PreviewStudio.tsx` — device frames (Phone / Tablet / Foldable / Desktop, portrait/landscape), zoom, per-screen selector, the real component tree rendered by the editor's `PreviewComponent` in a new `previewMode` (no selection, no drag), a toast for `show_message`, and a Runtime panel with screen/element/variable counts plus an activity log of events, messages and warnings.
- `PreviewComponent` is now exported and shared instead of duplicated; `updateNested` moved to `previewRuntime` and is used by the Visual editor too.
- Tests: `scripts/test-preview-runtime.mjs` (effects, nested updates, navigation + route params, loop cap, invalid destination, unwired screen, unmatched event, input purity) and `scripts/test-preview-studio-ui.mjs` (SSR render of toolbar, frame size, screen content, runtime panel, empty screen).

### Verification executed in this session
- `pnpm with 12.29.0 -r typecheck` — passes for all 3 packages.
- `pnpm with 12.29.0 test:core` — **nine** suites pass: Project Core, Codegen, Data Studio rules, Data Studio render, Code Studio render, Component Library, Visual Editor render, Preview Runtime, Preview Studio render.
- `pnpm with 12.29.0 build` — Vite production build succeeds.
- Browser: rendering recovered intermittently (one screenshot and one `document` click listener fired), but pointer events stopped reaching the page again immediately afterwards, so no new interaction claims are made for Code Studio, the component library or Preview Studio. They are covered by SSR render tests and pure runtime tests instead.

Not executed (stated explicitly): clicking through the three new surfaces in a browser, touch input, the GitHub Actions workflows, and compilation of the generated Android project (no JDK/Android SDK on this host).

## 2026-12-22 — Browser verification (part 2): Code Studio, Component Library, Preview Studio

The in-app browser's **trusted pointer input is still broken** (screenshots stay blank, real taps/clicks never reach the page), but the DOM and React handlers respond: clicking an element from script (`element.click()`) runs its handler normally. Every result below was observed in the live app at `http://127.0.0.1:4173/` against the production build `index-kYQtM3g8.js`, driven through the automation tools.

### Preview Studio — verified working
- "Preview" in the editor toolbar opens the studio; header back button reads "Back to design editor".
- Toolbar: Phone / Tablet / Foldable / Desktop + orientation buttons; switching to Tablet changed the frame caption to `820 × 1180 px · Tablet`, toggling orientation to `1180 × 820 px · Tablet`.
- Frame caption `390 × 844 px · Phone · transitions stop at 12`; the screen renders the project's real components (`NOVA browser test`).
- Runtime panel: `Screen Home`, `Elements 1` (later `2` after a library insert), `Variables 0`; empty activity state text present.
- Tapping an element ran the runtime for real: activity log showed `component.tap · NOVA browser test — stopped` plus the honest warning `No event node matches this event.` (the project has no logic graph yet).
- "Reset" cleared the log and logged `Preview reset to the last saved project state.`

### Code Studio — verified working
- "Code" in the toolbar opens the studio; file tree listed the real generator output: `settings.gradle.kts`, `build.gradle.kts`, `app/build.gradle.kts`, `AndroidManifest.xml`, `MainActivity.kt`, `NovaElement.kt`, `NovaGeneratedApp.kt`, `Home.kt`, `DataModels.kt`, `ApiDefinitions.kt`, `AiProviders.kt`.
- Summary counts: `11` generated files, `7` Kotlin sources, `3` Gradle scripts, `1` screen composable, `0` validation issues.
- Source viewer: `settings.gradle.kts — 15 lines · 258 B` with line numbers starting at 1; selecting `MainActivity.kt` swapped the content (15 lines, contains `setContent`).
- Search filter works: typing `kotlin` narrowed the tree to the 7 Kotlin files.
- "ZIP" generated the archive with no window errors and showed `Native Android project generated (11 files + Gradle wrapper).`

### Component Library — verified working
- Selecting an element changed the save input placeholder to `Name this element…`; Save stays disabled until a name is typed.
- Typing `Headline block` and saving created the entry (`Headline block — 1 element`) and cleared the input.
- Clicking the entry inserted a clone: layer tree went 1 → 2 elements and the new clone became the selected layer.
- Saving the same name as `headline BLOCK` was rejected with the exact toast `A library component with that name already exists.` — still 1 entry, and the save state stayed `Saved` (no project mutation).
- **Persistence**: Save, full page reload, reopen the project → the entry and both layers were restored from IndexedDB.

### Still not verified (environment limitation, not faked)
- Real pointer/touch input: dragging on the logic canvas, connect mode, drag-and-drop reordering, touch gestures, and native file-picker dialogs for images. These need trusted input events, which the in-app browser no longer delivers.
- The debugger UI, interrupted-save recovery, and image asset lifecycle in a browser.

## 2026-12-22 — Phase 6: AI Studio (implementation + tests + browser verification)

### What was built
- `apps/studio/src/lib/aiStudio.ts` — pure helpers: `buildAiRequest` (OpenAI-compatible and Anthropic request shapes, endpoint override, key handling), `requestRejection` (blocks *before* fetch: no provider, no model, local provider without endpoint, missing key, empty/oversized prompt), `buildSystemPrompt` / `buildUserPrompt` (teaches the model the NOVA component schema), `extractJson` (fences, surrounding prose, truncated/malformed JSON), `parseGeneration` (unknown types skipped with warnings, non-object props replaced, fresh IDs, 64-level depth and 500-component budgets), `readAssistantReply` (chat-completions and Anthropic content blocks), `describeAiFailure` (401/403/404/429/5xx/network distinguished honestly), `insertionPlanRejection`.
- `apps/studio/src/AISTudio.tsx` — provider picker (from the project's `aiProviders`), session-only masked API key (explicitly never stored), prompt with quick starters, target screen selector, Generate (real `fetch`), result tree with counts/warnings, "Insert into screen" using the component-library clone/budget rules, activity log, Save/Back with dirty-state handling.
- Wired into `App.tsx` (`activeStudio` gains `"ai"`) and the Visual editor toolbar as **AI** (save-then-open, like the other studios). `ai-*` styles incl. dark theme and responsive rules.

### Tests (11 suites green)
- `scripts/test-ai-studio.mjs` — request shapes for all three provider kinds, pre-fetch rejection matrix, JSON extraction edge cases, generation budgets (unknown type, bad props, 70-level chain capped at 64), assistant-reply parsing, failure descriptions, prompts, insert budget, and an end-to-end parse → insert → `validateProject`.
- `scripts/test-ai-studio-ui.mjs` — SSR render: provider options, masked key field, honest key note, resolved endpoint, disabled Generate with its visible reason, empty result/activity states, local-provider endpoint block, and the no-provider empty state pointing at the Data studio.

### Browser verification (live app, build `index-D_ffaL_f.js`)
- AI Studio opens from the toolbar with the configured provider `Provider 1 · gpt-4o`, masked `sk-…` key field, prompt textarea, 3 quick starters and both screens as insert targets.
- Blocked states are visible and correct: `Enter an API key for this provider.` (openai, no key) → after a key, `Describe what you want to build.` → after a prompt, Generate enables.
- A real request to `api.openai.com` failed at the network layer and the studio reported `The provider could not be reached. Check the endpoint URL and your network connection.` (the raw `Failed to fetch` copy was replaced with this after the first run).
- **Full happy path with a local endpoint**: added a `local` provider `Mock local · mock-1` in Data Studio pointing at `scripts/mock-ai-endpoint.py` (a mock OpenAI-compatible server with CORS preflight, started for this verification only), saved it, then generated from the AI Studio: real fetch → parsed `4 components ready` (column + text + input + button), tree rendered with 3 nested rows, log `Generated 4 components.`
- Insert → `Inserted 4 components into “Home”.`, state `Unsaved changes` → Save → `Saved on this device` → full page reload → layer tree shows all 6 elements restored from IndexedDB.

## 2026-12-23 — Logic Studio runtime verification, debugger fix, Android build pipeline

### Browser verification (Logic Studio — phase 3, previously the open item)
- **Connect flow works with real clicks**: enabled *Connect nodes*, tapped the `Screen opened` event node (status → `Choose destination…`, node marked `connect-source`), tapped the `Show message` node → `2 nodes / 1 connections`, the edge rendered and the button returned to normal. This closes the "canvas connect still unverified" item.
- **Run graph executes the real runtime**: `Run graph` produced `completed`, `2 steps`, `1 effects`, `2 traced nodes`, an *Execution debugger* timeline (`Screen opened` → `Show message`), the `show_message` effect and the node-ID trace, plus `Logic graph saved on this device.`

### Bug found and fixed: the debugger could never start
- `createLogicExecutionSession` returns `result.status: "stopped"` (nothing has executed yet), and `LogicStudio` disabled Step/Continue whenever the status was `stopped` — so after *Start debugger* both buttons were permanently disabled and the step-through was unreachable.
- Fix: the button rules moved into a pure module `apps/studio/src/lib/logicDebugger.ts` (`debuggerControlState`) that mirrors the session guard in `project-core` (`stepBudget > 0 && finished`), plus honest status labels: `Ready · no nodes executed` → `Step-by-step session` → `Paused at breakpoint` / `Execution completed` / `Execution stopped` / `Execution limit reached · Reset to run again`.
- Verified in the browser with the new build: Start → Step (enabled, `Step-by-step session`) → Step (`Execution completed`, both buttons disabled).
- New suite `scripts/test-logic-debugger.mjs` (12th suite in `test:core`): fresh session must be steppable, mid-execution, breakpoint pause, continue-to-completion, unmatched-event stop, exhausted budget, and reset — regression tests for this exact bug.

### Android build pipeline (phase 10) — GitHub Actions
- CI workflow is **green on GitHub** (typecheck, 12 suites, studio build, generator smoke test) — the "needs a runner" caveat is gone.
- Android workflow iterated to a real failure cause:
  1. `android-actions/setup-android@v3` failed on modern runners (`sdkmanager tools` no longer exists) → dropped; GitHub runners already ship a licensed SDK.
  2. Generated `settings.gradle.kts` had no `include(":app")` → `Task 'assembleRelease' not found in root project` → added (and asserted in `scripts/test-nova-codegen.mjs`).
  3. Missing `android.useAndroidX=true` → `:app:checkReleaseAarMetadata` failed on androidx.* → the generator now emits `gradle.properties`.
  4. Job logs are not downloadable from this network, so the workflow now prints the **actual Gradle failure cause** (not the stack trace) as `::error::` annotations, readable via `gh run view`.
- `scripts/test-code-studio-ui.mjs` file-count assertions now derive from `generateAndroidProject` instead of hardcoded numbers.

### Local Android build environment (new capability)
- The AntiGem `android-dev` extension's proot Ubuntu container has JDK + Android SDK (`android-setup.sh status`: java=yes sdk=yes, platforms android-36/37).
- Gradle 8.7 wrapper distribution downloaded and installed into the container's wrapper cache (`services.gradle.org` times out inside the container at 10 s).
- First real local attempt reached dependency resolution and failed only on network (`maven.aliyun.com` mirror unreachable) — not on generated code; a retry is in progress.

### Android build GREEN on GitHub Actions (phase 10 complete)
- Commit `438e8f5` → workflow run **51376971456**: every step ✓ (`Run verification suite` → `Generate native Android project` → `Build assembleRelease` → `Upload build artifacts`), exit 0. The CI workflow is green on the same commit (run 51376971311).
- The artifact `nova-android-assembleRelease` (id 17680478635, 6 059 782 bytes) was **downloaded** (`gh run download`, needed a retry — TLS handshake timeout on the first attempt) and inspected: `app-release-unsigned.apk`, 6 450 855 bytes, containing `classes.dex` (13.5 MB), `classes2.dex`, `lib/{arm64-v8a,armeabi-v7a,x86,x86_64}/libandroidx.*.so`, `assets/dexopt/baseline.prof`. It is a real Compose app build of the generated Kotlin.
- Defects fixed to get there (each one was the whole cause of a red run): `setup-android@v3` incompatible with modern runners → dropped; missing `include(":app")`; missing `android.useAndroidX=true` (new generated `gradle.properties`); Java 1.8 vs Kotlin 17 JVM-target mismatch (pinned both to 17); Compose renderer errors (`Column`/`Row` imported from `material3`, missing `@Composable`, `Modifier` imported from `ui.Modifier.Modifier` instead of `ui.Modifier`).
- The workflow prints the **real Gradle failure cause** as `::error::` annotations (job logs are not downloadable from this network) — every iteration above was diagnosed through `gh run view` annotations.
- Local build (proot Ubuntu, JDK + SDK 36.0.0): still stops at `Failed to find Build Tools revision 34.0.0`; copying/faking 34.0.0 was not recognized by AGP and `sdkmanager` cannot reach `dl.google.com` from the container. CI now provides the authoritative machine-compiled result, so this is no longer blocking.

## 2026-12-24 — browser verification batch: dragging, reorder, save failure, image lifecycle

### Multi-page navigation in the generated app (generator feature)
- `NOVA_APP_KOTLIN` now emits a real Material3 `TabRow` navigation for projects with 2+ pages (`rememberSaveable` page index, `when` over all `XScreen()` composables with an `else` fallback to the first page); a single-page project still renders its screen directly with no dead tab bar; a page-less project keeps the raw component fallback.
- `scripts/test-nova-codegen.mjs`: asserts `SettingsScreen()` is reachable, `TabRow` + its import, `rememberSaveable`, the `else -> HomeScreen()` fallback, and that a one-page project has no `TabRow`.
- Verified three ways: 12 green suites, Code Studio in the live app shows the single-page entry (`fun NovaGeneratedApp() { HomeScreen() }`) for the 1-page verification project, and the **Android workflow compiled the 2-page sample (run 51450115412, green)** — so the `TabRow` code is machine-compiled, not just eyeballed.

### Logic canvas node dragging (previously "pointer-driven, unverified")
- Synthetic `pointerdown/pointermove/pointerup` events on the first node moved it `(90px,90px)` → `(160px,135px)` — exactly the dispatched +70/+45 delta; the other node stayed put.
- Persistence: Save → `Logic graph saved on this device.` → full page reload → node still at `(160px,135px)`.

### Layer reordering (two mechanisms, both verified)
- **Up/down buttons in the layers panel**: clicked `Move Welcome back down` → order changed from `[... column, Welcome back, input, Continue]` to `[... column, input, Welcome back, Continue]`, with the autosave notice `All changes saved on this device.`
- **HTML5 drag-and-drop on the canvas**: synthetic `DragEvent`s with a constructed `DataTransfer` (dragstart on the last wrap → dragover/drop on the first) fired the real React handlers — the handler stored the true component UUID and `handleDropBefore` moved `Welcome back` from last to first in the layer list.

### Interrupted save: honest failure + recovery
- Patched `IDBDatabase.prototype.transaction` to throw, clicked Save → notice `Simulated interrupted save: storage transaction failed.` (the real error surfaced, no silent data loss, no fake success).
- Restored the prototype, clicked Save again → `All changes saved on this device.`; the project reloaded intact afterwards.

### Image asset lifecycle (full loop, in the live app)
- Native file choosers cannot be opened by this automation, so the PNG was assigned through `browser_upload_file` with `method: "drop"` targeted at `.asset-file-input` — the React `onChange` fired and the asset was created.
- Upload → grid item `nova-test-image.png | 0.00 MB · 1 used`, button flipped to `Replace image`, `<img>` rendered inside the phone screen.
- **Usage guard**: while attached, Delete was `disabled` with title `Remove this image from elements first`; after `Remove image from element` it became enabled.
- Delete → native `confirm()` answered through the dialog handler → grid empty, `Saved images` section gone, notice `All changes saved on this device.` Left the project clean.

### Zoom controls (replaces the obsolete "touch gestures" item)
- Logic canvas zoom buttons: `100%` → `−` → `90%` → `+` → `100%`.
- `grep -r "onTouch|TouchEvent|touchstart" apps/studio/src` returns **nothing**: the studios have no touch-event handlers at all (zoom is button-driven, dragging is pointer/drag based), so there is no touch gesture feature left to verify — the old gap item was based on a wrong assumption and is dropped from the remaining-work list.

## 2026-12-24 — image assets in the generated Android app

### The gap
- The generated renderer mapped `image` elements to an empty `Box { }` ("Image assets require the Android image loading pipeline"), and the ZIP export shipped no image bytes — so every NOVA app with pictures lost them on the way to Android.

### What was built
- **`generateAndroidProject(project, options)`** now accepts `options.imageAssets` (bytes keyed by resource id) and emits:
  - `app/src/main/res/drawable/nova_<sanitized-id>.<ext>` with the raw bytes on `GeneratedFile.binary` (`content` stays empty for binaries; `png/jpg/jpeg/webp` only — GIF/AVIF cannot be Android drawables and are skipped with an honest fallback, not corrupted);
  - `ImageAssets.kt` — a `@Composable novaImagePainter(assetId)` `when` table mapping each shipped asset to `painterResource(R.drawable…)`, always emitted (with `else -> null`) because the renderer references it.
- **Renderer**: the `image` branch now resolves the painter and renders `Image(painter, contentDescription = accessibilityLabel, contentScale = Fit/FillBounds/Crop from imageFit)` — the studio's accessibility label and fitting mode travel into Kotlin (added to `emitElements`); unknown/missing assets keep the empty `Box`.
- **ZIP export** (`nativeExport.ts`): `collectImageAssets` reads every image blob from IndexedDB (`assetRepository`) and packs the drawables into the archive; a missing blob degrades to the fallback instead of failing the export. New optional third parameter allows tests to inject bytes directly.
- **CLI/CI** (`scripts/generate-android-project.mjs`): writes `file.binary` when present and attaches a **structurally valid 1×1 PNG generated with `zlib.crc32`** as a synthetic `ci-pixel` resource, so GitHub Actions compiles the real `painterResource`/`R.drawable` branch on every push (aapt2 validates the PNG).

### Verification
- New 13th suite `scripts/test-native-export.mjs` (vite `ssrLoadModule` + stubbed `fetch`): the ZIP contains the text sources, `gradlew` + wrapper jar, `ImageAssets.kt` with the `painterResource` mapping, and the drawable **byte-for-byte round-trip**; without asset bytes the ZIP still builds and ships only the `else -> null` fallback. Chained into `test:core`.
- `scripts/test-nova-codegen.mjs` extended: drawable emitted with unchanged bytes, sanitized name (`Img-1_A` → `nova_img_1_a`), painter table entry, `Image`/`ContentScale` imports, `contentDescription` + `imageFit` mapping, GIF skipped, no-bytes fallback clean.
- 13 green suites + typecheck + build; Code Studio in the live app lists `ImageAssets.kt` with the real lookup (bundle `index-Bw4bTQP4.js`).
- GitHub Actions: runs **51450115412** (tab bar) and the `02e7fec` push both green — CI now machine-compiles the drawable + `painterResource` branch every push.

### Release APK signing (phase 10 finishing touch)
- The CI artifact was `app-release-unsigned.apk` — real but not installable. `.github/workflows/android.yml` gained a **Sign the release APK** step: it uses the repository secrets (`ANDROID_KEYSTORE_BASE64` + password/alias) when configured, otherwise generates an ephemeral CI keystore and emits a `::warning::` saying so; `apksigner sign` + `apksigner verify --print-certs` run in the step, the unsigned file is removed, and `bundleRelease` outputs are signed with `jarsigner` (the JAR scheme App Bundles use).
- Verified end to end: run **51568473022** green (`✓ Sign the release APK`), artifact `nova-android-assembleRelease` (6 075 943 bytes) downloaded, and `apksigner verify --print-certs` inside the Android container reports `Signer #1 certificate DN: CN=NOVA Studio CI, OU=CI` — a genuinely installable APK.
- The failure-report step now distinguishes "Gradle failed" from "a later step failed" so a signing error is not mislabelled as a build error.
- **App Bundle path verified too**: dispatched `workflow_dispatch` with `task=bundleRelease` (run **51570214506**) → `✓ Build bundleRelease`, `✓ Sign the release APK`, artifact `nova-android-bundleRelease` (6 088 109 bytes) downloaded, `jarsigner -verify` reports **`jar verified.`** with `META-INF/NOVA.SF` + `META-INF/NOVA.RSA` present (the PKIX/self-signed warnings are expected for the CI key; `apksigner` reported the same `CN=NOVA Studio CI` signer for the APK).

### Decision: data-store runtime code dropped from the optional generator depth
- The generated app was slated to gain "data-store runtime code", but no component in `project-core` and no runtime path (`previewRuntime`, Preview Studio) binds UI to Data Studio collections, and logic graphs are not exported to Kotlin either — so generated store code would be unreachable dead code, against the "real functionality only" rule. Revisit when a binding feature ships in the studio itself.

## 2026-12-25 — local on-device build succeeded

- The generated project now **builds on this device**: proot Ubuntu container (JDK + Android SDK), `./gradlew assembleDebug` → `BUILD SUCCESSFUL in 2h 54m`, producing `AndroidProjects/nova-generated/app/build/outputs/apk/debug/app-debug.apk` (8 656 826 bytes).
- `apksigner verify --print-certs` on the local APK reports `CN=Android Debug` (the standard debug key), and the archive contains `classes.dex` (17 MB) plus `lib/arm64-v8a/*.so` — the generated Kotlin was machine-compiled on-device, not only on CI.
- Two environment obstacles were resolved, both local-only (the repository is unchanged):
  1. The container ships platforms `android-36/37` and `build-tools 36.0.0` only, while the generator targets SDK 35 / build-tools 34, and `sdkmanager` cannot reach `dl.google.com` from this network. The scratch copy was aligned with `compileSdk/targetSdk = 36` + `buildToolsVersion = "36.0.0"`.
  2. `maven.aliyun.com/repository/google` returned a transient `502 Bad Gateway` for the Compose artifacts; a retry resolved everything (`repo1.maven.org` and aliyun central were healthy throughout).
- Open follow-up (non-blocking, documented): configure `ANDROID_KEYSTORE_BASE64` repository secrets to replace the ephemeral CI signing key.
- **Correction to the first `aapt2` observation**: the missing `nova_ci_pixel` drawable was *not* resource shrinking (the generated `app/build.gradle.kts` sets no minify/shrink flags). The local copy at `~/AndroidProjects/nova-generated` had simply been generated **before** the image-emission feature shipped — it contained no `ImageAssets.kt` and no `res/drawable/` directory at all. Regenerating it with the current CLI produced `app/src/main/res/drawable/nova_ci_pixel.png` plus the `novaImagePainter("ci-pixel") -> painterResource(R.drawable.nova_ci_pixel)` lookup; a follow-up incremental build (`BUILD SUCCESSFUL in 1m 37s`, warm Gradle cache) then proved it: `aapt2 dump resources app-debug.apk` reports `resource 0x7f040013 drawable/nova_ci_pixel` with `res/drawable/nova_ci_pixel.png type=PNG`, and the archive lists the 69-byte file — so the image-emission path is now verified by a real local compile + resource dump, not only by CI compiling `painterResource`.

## 2026-12-25 — user-reported white screen: launcher icon, theme and edge-to-edge fixes

### The report
- A user installed the locally built `app-debug.apk` and reported: **white app screen with only the app name at the top** (name recalled imprecisely — the APK's real label is `Sample NOVA Project`).

### Diagnosis (static, since no device log was reachable)
- Verified the APK is complete: `aapt2 dump badging` shows a launchable `com.example.novaapp.MainActivity`, and all generated classes (`MainActivity`, `HomeKt`, `NovaGeneratedAppKt`, `ImageAssetsKt`, `SettingsKt`, 17 total) plus every Compose entry point (`TabRowKt`, `ComponentActivityKt`, `saveable/RememberSaveableKt`) are present in the dex files.
- Runtime log access was unavailable: standalone `adb` sees no device, `rish` reports "Shizuku is not running", no `su`, and the Android Automation MCP is not set up — so `logcat` was impossible from this host.
- The badging output exposed **three real generator defects**:
  1. **`icon=''`** — no launcher icon was ever generated (an existing test even asserted the manifest must NOT reference `@mipmap/ic_launcher` "that are not generated"). On Android 12+ that means a blank/white icon in the launcher and on the splash screen — matching the user's white-first impression.
  2. **No `android:theme`** — the framework default theme shows an ActionBar, so the app label sits at the top of the screen with the Compose content below it — exactly the reported "name at the top" layout.
  3. **No `android:supportsRtl`** and **no system-bar insets handling** — with `targetSdk` 35+, Android 15+ enforces edge-to-edge, so content can draw under the status bar without padding.

### Fixes (all in `packages/nova-codegen/src/index.ts`)
- Manifest now emits `android:icon="@mipmap/ic_launcher"`, `android:theme="@android:style/Theme.Material.Light.NoActionBar"` and `android:supportsRtl="true"`.
- New generated resources (minSdk 26 means the adaptive icon alone covers every supported device): `res/mipmap-anydpi-v26/ic_launcher.xml`, `res/values/colors.xml` (`nova_launcher_background`), `res/drawable/nova_launcher_foreground.xml` (vector "N" mark).
- All three `NovaGeneratedApp` branches (0/1/2+ pages) now root in `Column(modifier = Modifier.systemBarsPadding())`, which is a no-op on pre-Android-15 windows and corrects the position on edge-to-edge devices.
- `MainActivity` gained an **offline diagnostics block**: an uncaught-exception handler writes `nova-crash.txt` to the public Download folder (via MediaStore on API 29+, app-specific storage below), and a `LaunchedEffect` writes `nova-status.txt` ("first composition completed") after the first successful composition — so a developer with shell access can distinguish crash vs. never-rendered vs. rendered-but-invisible without `logcat`.
- **Bug found while testing**: a 0-page project did not emit `NovaGeneratedApp.kt` at all (the `pages.length > 0` guard), yet `MainActivity` calls it — the output would not compile. The entry composable is now always emitted; the raw-component fallback branch is reachable.

### Verification
- `scripts/test-nova-codegen.mjs` extended: manifest icon/theme/RTL assertions (replacing the old "must not reference an icon" test), adaptive-icon/color/foreground resource assertions, `systemBarsPadding` in all branches, and the crash/status diagnostics in `MainActivity`.
- 13 green suites + typecheck + build; the regenerated local project emits 18 files (was 15) and `assembleDebug` re-compiles it.
