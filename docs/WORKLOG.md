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
