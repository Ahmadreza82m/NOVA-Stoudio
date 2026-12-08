# NOVA Studio

A mobile-first visual Android app development studio.

## Product direction
NOVA Studio is designed around a shared, versioned project model. The visual editor, logic editor, data tools and Kotlin generator will operate on the same project representation.

## Current milestone
**Foundation scaffold** — repository structure, PWA shell, design tokens and the first versioned project schema.

This is an early foundation, not a finished app builder. APK generation, visual editing, logic execution and Kotlin code generation are not implemented yet.

## Planned architecture
- `apps/studio`: React + TypeScript PWA
- `packages/project-core`: project schema and validation
- `packages/design-studio`: visual editor (planned)
- `packages/logic-studio`: node-based logic editor (planned)
- `packages/code-generator`: Kotlin / Jetpack Compose generator (planned)
- `android/runtime`: generated Android runtime (planned)

## Development
Requires Node.js 20+ and pnpm 9+.

```bash
pnpm install
pnpm dev
```

## Principles
- Mobile-first, touch-friendly authoring.
- One source of truth for project data.
- Offline-capable editing where practical.
- Generated native Android applications; no WebView wrapper as the final output.
- Honest capability status: planned features are not presented as implemented.
