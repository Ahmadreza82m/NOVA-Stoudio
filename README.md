# NOVA Studio

NOVA Studio is a mobile-first authoring environment for creating native Android applications. The studio itself is a web application; the intended generated deliverable is native Kotlin + Jetpack Compose, not a WebView wrapper.

## Current implementation

### Implemented in the foundation
- React + Vite studio shell with responsive dashboard layout.
- Create projects with an initial Android page and baseline app configuration.
- Persist project documents in browser IndexedDB on the current device.
- List and search saved projects.
- Rename and delete saved projects.
- Export and import versioned `.nova.json` project files with validation.
- Shared TypeScript project model with validation for metadata, Android package/version settings, page IDs/routes and resource records.

### Not implemented yet
- Visual screen editor and component palette.
- Logic graph editor and runtime semantics.
- Data/backend connectors.
- Asset manager and design system editor.
- Kotlin/Jetpack Compose generator and Android runtime template.
- Preview, device testing and APK/AAB generation.

## Development

Requirements: Node.js 20+ and pnpm 9+.

```bash
pnpm install
pnpm dev
```

The studio is currently a browser-based local workspace. Projects remain in the browser's IndexedDB until exported; clearing browser site data can remove local projects. Export important work regularly.

## Architecture

- `apps/studio`: authoring UI.
- `packages/project-core`: versioned project document model, validation and portable project-file serialization.
- `docs/ARCHITECTURE.md`: product boundaries and engineering constraints.

GitHub Actions and Android build workflows are intentionally deferred until the product implementation is complete.


## Current implementation status

The first Visual Design Studio slice is implemented: projects open in an editor, users can add and configure basic screen components, manage multiple pages, preview a phone-sized screen, and save changes to local IndexedDB storage. The editor currently provides a structured 2D preview, not a full Android renderer. Nested visual layout editing, drag-and-drop positioning, undo/redo, and native Kotlin generation remain planned. Build and runtime verification have not yet been completed.

The editor now includes an adjustable phone-preview zoom control and avoids generating duplicate page routes when pages have previously been removed. These changes are committed; automated build/runtime verification is still outstanding.

The Visual Design Studio now supports a first nested-layout editing slice: Card, Column, and Row components initialize child collections; users can add text, button, image, and spacer children from the inspector; nested elements render recursively, can be selected and edited, reordered within their parent, and removed recursively. Nested layout behavior has not yet been build- or browser-tested.
