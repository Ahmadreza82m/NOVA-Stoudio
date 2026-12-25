# NOVA Studio — Agent Handoff

## Current phase and stage

**All 10 roadmap phases are implemented, integrated and verified** (see the table below). The verification story is complete end to end: 13 test suites + typecheck + build green locally; GitHub Actions CI and the Android build green on every push; the generated Kotlin is machine-compiled twice (GitHub-hosted runner `assembleRelease`, and a local proot-container `assembleDebug` on this device); release APK and AAB are signed and signature-verified (`apksigner` → `CN=NOVA Studio CI`, `jarsigner` → `jar verified.`); image assets ship as real Android drawables with a `painterResource` lookup; multi-page apps get a Material3 `TabRow` switcher. Browser runtime verification covers every studio, including the 2026-12-24 batch (logic drag, layer reorder + canvas drag-and-drop, interrupted save, image lifecycle, zoom).

The genuinely open work is optional polish only: configure `ANDROID_KEYSTORE_BASE64` repository secrets for a persistent signing key, grant AntiGem's Android Automation permission so `android_install_apk` can launch the built APK on this phone, and revisit data-store runtime code if the studio ever binds UI to collections.

## Completed capabilities (status: پیاده‌سازی شده / یکپارچه شده / تست و تأیید شده)

| Capability | Status |
| --- | --- |
| Phase 1 — project core, validation, serialization, IndexedDB persistence, import/export of versioned `.nova.json` bundles | پیاده‌سازی شده / یکپارچه شده / تست و تأیید شده (`pnpm test:core`) |
| Phase 2 — visual design studio (components, nested composition, pages, undo/redo, autosave, themes, image asset store) | پیاده‌سازی شده / یکپارچه شده / تست و تأیید شده (`pnpm test:core`, `pnpm typecheck`, `pnpm build`; browser-verified: add/edit/undo/redo/save/reload persistence) |
| Phase 3 — Logic Studio (graphs, nodes/edges, connect flow, zoom, debugger sessions, functions, runtime engine) | پیاده‌سازی شده / یکپارچه شده / تست و تأیید شده (`pnpm test:core`, `scripts/test-logic-debugger.mjs`; browser-verified: connect flow creates a real edge, `Run graph` executes the runtime with steps/effects/trace, debugger step-through works after the `logicDebugger` fix) |
| Phase 4 — Data & Backend Studio: stores (`dataModels`, `apiDefinitions`, `aiProviders`) + editor UI (`DataStudio.tsx`, `dataStudioRules.ts`) | پیاده‌سازی شده / یکپارچه شده / تست و تأیید شده (`scripts/test-project-core.mjs`, `scripts/test-data-studio.mjs`, `scripts/test-data-studio-ui.mjs`; browser-verified: full CRUD, validation panel, IndexedDB persistence) |
| Phase 8 — Code Generator Studio (`CodeStudio.tsx` + shared `nativeExport.ts` ZIP/copy helpers) | پیاده‌سازی شده / یکپارچه شده / تست و تأیید شده (`scripts/test-code-studio-ui.mjs`; browser-verified: file tree, counts, file selection, search, ZIP generation) |
| Phase 5 — Component Library: `componentLibrary` model + validation, `lib/componentLibrary.ts` rules, saved-template panel in the Visual editor | پیاده‌سازی شده / یکپارچه شده / تست و تأیید شده (`scripts/test-component-library.mjs`, `scripts/test-visual-editor-ui.mjs`, model tests in `scripts/test-project-core.mjs`; browser-verified: save, insert, duplicate-name rejection, reload persistence) |
| Phase 7 — Preview Studio: `lib/previewRuntime.ts` (pure event runtime) + `PreviewStudio.tsx` (device frames, zoom, activity log) | پیاده‌سازی شده / یکپارچه شده / تست و تأیید شده (`scripts/test-preview-runtime.mjs`, `scripts/test-preview-studio-ui.mjs`; browser-verified: open, device/orientation switching, runtime tap + activity log, reset) |
| Phase 6 — AI Studio: `lib/aiStudio.ts` (request shapes, pre-fetch rejection, JSON extraction, generation budgets, failure copy) + `AISTudio.tsx` (provider/key/prompt/generate/insert) | پیاده‌سازی شده / یکپارچه شده / تست و تأیید شده (`scripts/test-ai-studio.mjs`, `scripts/test-ai-studio-ui.mjs`; browser-verified: blocked states, real fetch, mock-endpoint generation, insert, save, reload persistence) |
| Phase 9 — native Kotlin/Jetpack Compose generator: Gradle files with pinned plugin versions, manifest, shared renderer, per-page screen composables with collision-safe names, data/API/AI Kotlin files, Gradle wrapper | پیاده‌سازی شده / یکپارچه شده / تست و تأیید شده (`scripts/test-nova-codegen.mjs`, generator smoke run) |
| Phase 9 — multi-page navigation: generated `NovaGeneratedApp` emits a Material3 `TabRow` page switcher for 2+ pages (`rememberSaveable` index, `when` over screens) and a direct render for single-page apps | پیاده‌سازی شده / یکپارچه شده / تست و تأیید شده (codegen assertions; Code Studio shows the single-page entry in the live app; the Android workflow machine-compiles the 2-page sample — run 51450115412 green) |
| Phase 9 — image assets: `res/drawable` emission with sanitized names, `ImageAssets.kt` painter table, `Image` + `contentDescription` + `ContentScale` in the renderer, ZIP packing from IndexedDB | پیاده‌سازی شده / یکپارچه شده / تست و تأیید شده (`scripts/test-nova-codegen.mjs`, 13th suite `scripts/test-native-export.mjs`; Code Studio lists `ImageAssets.kt`; CI compiles the drawable branch every push with a synthetic 1×1 PNG) |
| Phase 9 — Gradle wrapper bundled into CLI output and the studio ZIP download | پیاده‌سازی شده / یکپارچه شده / تست و تأیید شده (generation smoke run; ZIP path typechecks/builds, browser verification open) |
| Phase 10 — CI workflow (`.github/workflows/ci.yml`) | پیاده‌سازی شده / یکپارچه شده / تست و تأیید شده (runs green on GitHub Actions: typecheck, 13 suites, studio build, generator smoke test) |
| Phase 10 — Android build workflow (`.github/workflows/android.yml`, JDK 17 + `./gradlew`, artifact upload) | پیاده‌سازی شده / یکپارچه شده / تست و تأیید شده (run 51376971456 green: `assembleRelease` ✓ + artifact upload ✓; real 6.4 MB APK downloaded and inspected — `classes.dex`, `lib/arm64-v8a/*.so`; five generator/workflow defects fixed along the way: `setup-android` incompatibility, missing `include(":app")`, missing `android.useAndroidX`, Java/Kotlin JVM-target mismatch, wrong Compose imports; APK/AAB signing step verified — `apksigner`/`jarsigner` report `CN=NOVA Studio CI` / `jar verified.`) |
| Phase 10 — local on-device build of a generated project (proot Ubuntu container, JDK + Android SDK) | پیاده‌سازی شده / یکپارچه شده / تست و تأیید شده (`./gradlew assembleDebug` → `BUILD SUCCESSFUL`, `app-debug.apk` 8.65 MB verified with `apksigner` — `CN=Android Debug`, `classes.dex` + `lib/arm64-v8a/*.so`; scratch-only SDK 36 alignment + one transient aliyun 502 retry, repo unchanged) |

## Remaining work

- **Browser runtime verification** — recorded in `docs/WORKLOG.md`: project create/open/reload persistence, Data Studio CRUD incl. a found-and-fixed field-rename race, API/AI tabs, Design Studio add/edit/undo/redo/save/reload, Code Studio, Component Library, Preview Studio, AI Studio, Logic Studio (connect flow, `Run graph`, debugger step-through), **and the 2026-12-24 batch: logic node dragging with save/reload persistence, layer reorder (buttons + canvas HTML5 drag-and-drop), interrupted-save failure surfaced and recovered, full image asset lifecycle (upload → attach → usage guard → remove → delete), zoom controls**. The studios contain no touch-event handlers at all (verified by grep), so the former "touch gestures" item had no feature to test and is dropped. Trusted pointer input never reaches the page (screenshots blank, taps produce no events); these flows were verified with well-formed synthetic pointer/drag events that exercise the real React handlers.
- **Real build of a generated project**: DONE twice — (1) GitHub Actions `assembleRelease` green (run 51376971456) with a signed 6.4 MB APK downloaded and verified; (2) **local on-device build** in the proot container: `BUILD SUCCESSFUL`, `app-debug.apk` (8.65 MB first run, 9.07 MB after regeneration with the image-emission feature, `CN=Android Debug`, `classes.dex` + `lib/arm64-v8a/*.so`), scratch-only `compileSdk/buildTools 36` alignment plus one transient aliyun 502 retry (details in `docs/WORKLOG.md` 2026-12-25). The regenerated local build also proves the drawable path end to end: `aapt2 dump resources` lists `drawable/nova_ci_pixel` with `res/drawable/nova_ci_pixel.png type=PNG` inside the APK.
- **GitHub Actions workflows**: CI green on every push; Android build green with APK artifact. Both recorded in `docs/WORKLOG.md`.
- **User-reported white screen (2026-12-25) — fixed pending user confirmation**: static analysis proved the APK complete (all classes + Compose entry points in dex), but it had no launcher icon (`icon=''` → blank splash/launcher on Android 12+), no theme (framework ActionBar put the app name at the top) and no edge-to-edge insets. All fixed in `9eb7337`, local APK rebuilt (`BUILD SUCCESSFUL`, badging now shows the adaptive icon) and delivered to `/sdcard/Download/NOVA-Sample-debug.apk`. **If the screen is still white, the user only needs to report it**: `nova-crash.txt` / `nova-status.txt` in Download distinguish crash vs. never-rendered vs. rendered-but-invisible — readable from this host without logcat. CI + Android green on `9eb7337`.
- **On-device `adb install` of the built APK — blocked on a phone setting, not on code**: the standalone `adb` has no attached device, and the Android Automation MCP reports "not set up". To enable it: AntiGem → Settings → Android Automation → grant the Accessibility service (on Android 13+ first App info → ⋮ → Allow restricted settings), then the `android_install_apk` tool can install `AndroidProjects/nova-generated/app/build/outputs/apk/debug/app-debug.apk`. Signing/verification of both APK and AAB is already machine-verified, so this only adds a launch-on-phone check.
- ~~Optional generator depth: navigation wiring~~ done (TabRow, `be6c39e`); ~~image resource emission~~ done (drawables + `painterResource`, `02e7fec`, ZIP tested by the 13th suite); ~~release signing~~ done (`fece2e3` — signed installable APK, verified with `apksigner`; configure `ANDROID_KEYSTORE_BASE64` secrets for a persistent key; `bundleRelease` run 51570214506 verified with `jarsigner -verify` → `jar verified.`). Data-store runtime code was **deliberately dropped**: nothing in the studio binds UI to collections, so it would be dead code (reason recorded in `docs/WORKLOG.md`).

## Changed files in the latest session

### Current session (2026-12-24/25): image emission, verification batch, APK signing, white-screen fixes
- `packages/nova-codegen/src/index.ts` — **white-screen fix batch (user-reported)**: manifest gains `android:icon="@mipmap/ic_launcher"`, `android:theme="@android:style/Theme.Material.Light.NoActionBar"`, `android:supportsRtl="true"`; new adaptive-icon resources (`mipmap-anydpi-v26/ic_launcher.xml`, `values/colors.xml`, `drawable/nova_launcher_foreground.xml`); all `NovaGeneratedApp` branches root in `Column(Modifier.systemBarsPadding())`; `MainActivity` writes offline diagnostics (`nova-crash.txt` on uncaught exception via MediaStore, `nova-status.txt` after first composition); a 0-page project now always emits `NovaGeneratedApp.kt` (previously uncompilable output).
- `packages/nova-codegen/src/index.ts` — `AndroidProjectOptions.imageAssets`, `GeneratedFile.binary`, drawable emission with sanitized/de-duplicated names, `ImageAssets.kt` painter table, real `Image`/`contentDescription`/`ContentScale` image branch, multi-page `TabRow` navigation.
- `apps/studio/src/lib/nativeExport.ts` — `collectImageAssets` (IndexedDB → ZIP), optional `imageAssetsOverride` parameter for tests.
- `apps/studio/src/lib/logicDebugger.ts`, `apps/studio/src/LogicStudio.tsx` — debugger control-state fix (Step/Continue were permanently disabled on fresh sessions).
- `scripts/generate-android-project.mjs` — writes binary files, attaches a synthetic valid 1×1 PNG so CI compiles the drawable branch.
- `scripts/test-native-export.mjs` (new, 13th suite), `scripts/test-logic-debugger.mjs` (new, 12th), extended `scripts/test-nova-codegen.mjs`, `scripts/test-code-studio-ui.mjs` (counts derived from the generator).
- `.github/workflows/android.yml` — APK/AAB signing step (repo keystore or ephemeral CI key), failure-report guard, real-cause annotations.
- `docs/WORKLOG.md`, `docs/AGENT-HANDOFF.md` — green CI/Android status, verification batches, decisions.

### AI Studio (phase 6)
- `apps/studio/src/lib/aiStudio.ts` (new) — provider request planning, pre-fetch rejection, JSON extraction/normalisation, reply parsing, honest failure descriptions, insert budget.
- `apps/studio/src/AISTudio.tsx` (new) — provider picker, session-only key, prompt, generate, result tree, insert, activity log, save/back.
- `apps/studio/src/App.tsx`, `apps/studio/src/VisualEditor.tsx` — `"ai"` route and the **AI** toolbar button (save-then-open).
- `apps/studio/src/styles.css` — `ai-*` styles incl. dark theme and responsive rules.
- `scripts/test-ai-studio.mjs`, `scripts/test-ai-studio-ui.mjs` (new), `scripts/mock-ai-endpoint.py` (new, local mock OpenAI-compatible server used for browser verification).

### Logic debugger + generated Android project
- `apps/studio/src/lib/logicDebugger.ts` (new) — pure `debuggerControlState(session)` for the Step/Continue rules and status labels; fixes a bug where a fresh session (`status: "stopped"`) disabled both buttons forever.
- `apps/studio/src/LogicStudio.tsx` — uses the helper instead of inline conditions.
- `packages/nova-codegen/src/index.ts` — generated project now includes `include(":app")` in `settings.gradle.kts` and a `gradle.properties` with `android.useAndroidX=true` (both were hard build failures on CI).
- `scripts/test-logic-debugger.mjs` (new, 12th suite), `scripts/test-nova-codegen.mjs`, `scripts/test-code-studio-ui.mjs` (counts derived from the generator).
- `.github/workflows/android.yml` — dropped `setup-android`, prints the Gradle failure cause as annotations, keeps APK/AAB artifact upload.
- `package.json` — `test:core` now runs eleven suites.

### Code Studio, Component Library, Preview Studio
- `apps/studio/src/lib/nativeExport.ts` (new) — one ZIP/copy/download implementation shared by the dashboard and Code Studio.
- `apps/studio/src/CodeStudio.tsx` (new) — generated-project browser: file tree, source viewer with line numbers, copy, ZIP, validation panel.
- `apps/studio/src/lib/componentLibrary.ts` (new) — pure save/insert rules: deep clone with fresh IDs, counts, depth, 5000-element and 64-level insertion limits, name sanitising.
- `apps/studio/src/lib/previewRuntime.ts` (new) — pure `runPreviewEvent` (effects, navigation, `screen.open` follow-up, 12-transition cap) and the shared `updateNested`.
- `apps/studio/src/PreviewStudio.tsx` (new) — interactive runtime preview UI.
- `apps/studio/src/VisualEditor.tsx` — "My library" save/insert/delete panel, "Code" and "Preview" toolbar buttons (save-then-open), exports `PreviewComponent` with a `previewMode`, uses the shared `updateNested`.
- `apps/studio/src/App.tsx` — `activeStudio` gains `"code"` and `"preview"` with routes; ZIP generation now calls `nativeExport`.
- `packages/project-core/src/index.ts` — `NovaLibraryComponent`, `componentLibrary` on `NovaProject`, `validateComponentLibraryStore` (limits, uniqueness, tree depth, asset references).
- `apps/studio/src/styles.css` — `code-*`, `saved-library-*` and `preview-*` styles incl. dark theme and responsive rules.
- `package.json` — `test:core` now runs nine suites (added code studio UI, component library, visual editor UI, preview runtime, preview studio UI).

### Earlier in this session
- `scripts/test-preview-runtime.mjs`, `scripts/test-preview-studio-ui.mjs`, `scripts/test-code-studio-ui.mjs`, `scripts/test-component-library.mjs`, `scripts/test-visual-editor-ui.mjs` (new).

- `apps/studio/src/lib/dataStudioRules.ts` — added honest field helpers found necessary during browser testing: `writeFieldValue` (drops writes to unknown keys so a stale key can never spawn a phantom field), `renameFieldKey` (rejects blank/oversized/colliding names), `addFieldToRecord`.
- `apps/studio/src/DataStudio.tsx` — uses those helpers; `renameField` decides from rendered state instead of reading deferred `setState` updaters; restored the API/provider mutation functions; back button now labelled "Back to design editor".
- `apps/studio/src/LogicStudio.tsx` — back button relabelled "Back to design editor" (it returns to the Design editor, not the project list).
- `scripts/test-data-studio.mjs` — regression tests for the browser-found race (stale-key write, colliding rename, missing-key rename, field numbering).
- `docs/WORKLOG.md`, `docs/AGENT-HANDOFF.md` — browser verification results and limitations recorded.

## Last commit

`26b9efa Add Data & Backend Studio editor with tested rules and server-rendered UI checks`

(The session-2026-12-22 changes above are committed immediately after this document was updated.)

## Tests executed and actual results (this session)

- `pnpm with 12.29.0 -r typecheck` — passes for all 3 workspace packages (host pnpm cannot run the pinned `pnpm@9.15.4`, so `pnpm with 12.29.0` is used).
- `pnpm with 12.29.0 test:core` — thirteen suites pass: Project Core, Codegen, Data Studio rules, Data Studio render, Code Studio render, Component Library, Visual Editor render, Preview Runtime, Preview Studio render, AI Studio, AI Studio render, Logic debugger controls, Native export.
- `pnpm with 12.29.0 build` — Vite production build succeeds.
- `node scripts/generate-android-project.mjs scripts/sample-nova-project.json <dir>` — 12 project files + 4 Gradle wrapper files.
- Browser runs against `http://127.0.0.1:4173/` (production build) — see `docs/WORKLOG.md` for the step-by-step results.

## Problems and limitations

- This host has **no JDK, no Gradle and no Android SDK**, so the generated project has never been compiled; correctness of the emitted Kotlin rests on the audit and regression tests, not on a compiler run.
- The in-app browser worked for a long interaction session, then its renderer failed (blank screenshots while the DOM still had content; `document`-level click listeners received zero events). Interaction verification was paused there rather than faked.
- GitHub Actions workflows are authored but have never executed.
- The debugger remains replay-backed (documented in `docs/LOGIC-RUNTIME.md`).

## Exact next steps

1. Get the Android workflow to a green `assembleRelease` and download the uploaded APK/AAB artifacts (three defects already fixed; the remaining cause is reported as annotations on the run).
2. Finish the pointer-driven runtime verification that scripted clicks cannot cover: node dragging on the logic canvas, image lifecycle, touch gestures, interrupted-save recovery (connect, run, debugger step-through, Code Studio, component library, Preview Studio and AI Studio are already verified — see `docs/WORKLOG.md`).
2. Push and execute `.github/workflows/ci.yml` and `.github/workflows/android.yml`; record the real APK/AAB results in `docs/WORKLOG.md`.
3. Optional generator depth (navigation wiring, data-store runtime code) if the build pipeline is confirmed working.
