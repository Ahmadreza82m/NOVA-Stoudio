# NOVA Studio — Architecture Notes

## Product boundary
NOVA Studio is the authoring environment. The Android application produced by it is a separate native deliverable. The final app must not be a WebView wrapper.

## Source of truth
All editors read and write a versioned project document owned by `packages/project-core`. Editors must not maintain competing copies of page, logic or data definitions.

## Planned pipeline
1. Authoring UI edits the project document.
2. Core validation checks schema, references and platform constraints.
3. A deterministic generator translates supported project constructs into Kotlin and Jetpack Compose.
4. Android Gradle Plugin builds the generated project in a controlled CI environment.
5. The user receives APK/AAB artifacts and a build report.

## Current implementation boundary
Implemented in the foundation scaffold:
- React/Vite studio shell and responsive dashboard layout.
- Initial versioned project TypeScript model and basic validation.
- PWA web manifest metadata.

Not implemented yet:
- Persistent project storage and import/export.
- Drag-and-drop visual editor.
- Logic graph editor and execution semantics.
- Data/backend connectors.
- Kotlin/Compose code generation.
- Android runtime template and APK/AAB build pipeline.
- Automated tests and CI.

## Engineering constraints
- Use stable IDs for all editable entities.
- Version every persisted schema and provide explicit migrations.
- Never silently discard unsupported project constructs.
- Keep secrets out of project JSON and source control.
- Treat generated code as deterministic output from the project model.
- Mark features as implemented only after tests verify them.
