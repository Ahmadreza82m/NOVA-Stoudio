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
