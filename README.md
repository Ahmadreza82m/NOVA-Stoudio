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
