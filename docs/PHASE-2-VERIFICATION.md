# Phase 2 — Visual Design Studio verification

This checklist is the acceptance gate for closing Phase 2. Source implementation is not treated as verified until the relevant checks have been run in a real browser.

## A. Project lifecycle

- [ ] Open the studio on a clean browser profile; confirm the dashboard loads without console errors.
- [ ] Create a project; confirm it appears in the dashboard.
- [ ] Trigger project creation rapidly using Enter and the Create button; confirm only one project is created.
- [ ] Reload the browser; confirm the project remains available.
- [ ] Rename a project; confirm the new name survives reload.
- [ ] Attempt to create or rename a project with more than 120 characters; confirm it is rejected with a clear message.
- [ ] Simulate an IndexedDB open/transaction failure during project creation and rename; confirm the dashboard shows an error and remains usable.
- [ ] Search for a project; confirm filtering and empty results behave correctly.
- [ ] Delete a project; confirm it disappears and its unshared local assets are cleaned up.
- [ ] Open the same workspace in two tabs; add an image in the editor without saving its project reference yet, refresh the dashboard in the other tab, and confirm the in-progress image is not deleted.

## B. Visual editor and page management

- [ ] Open a project and confirm its first page is selected.
- [ ] Add, rename, switch between and delete pages; confirm at least one page always remains.
- [ ] Attempt to rename a page with more than 120 characters; confirm it is rejected with a clear message.
- [ ] Add every supported element: Text, Button, Card, Column, Row, Image and Spacer.
- [ ] Edit text, typography, colors, spacing, sizing, borders, opacity, shadows and accessibility labels.
- [ ] Nest elements inside containers and confirm the layer tree mirrors the hierarchy.
- [ ] Collapse a layer branch, select a deeply nested element and confirm its ancestors expand.
- [ ] Reorder siblings using inspector controls and per-layer up/down controls on touch; verify first/last items disable the unavailable direction, and test drag-and-drop separately where supported.
- [ ] Attempt to drag a component subtree into a location that would exceed 64 nesting levels and into its own descendant; confirm both moves are rejected with a clear notice.
- [ ] Duplicate a nested subtree; confirm all descendant IDs are unique.
- [ ] Duplicate a deeply nested component subtree near the 64-level limit; confirm a duplicate that would exceed the limit is rejected.
- [ ] Undo and redo edits, including page changes and nested component operations; verify Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z and Ctrl/Cmd+Y outside editable fields.
- [ ] Change preview zoom; confirm it does not modify saved project data and the canvas stage keeps the scaled device frame fully visible.
- [ ] Set a child width to 50% inside a Column and a Row; confirm it occupies 50% of the parent content width rather than being scaled twice.
- [ ] Add enough content to exceed the phone viewport; confirm vertical scrolling works when enabled and content is clipped when disabled.

## C. Assets and portable projects

- [ ] Add a supported, non-empty image up to 15 MB; confirm it renders in the canvas.
- [ ] Attempt to add an empty file and an image when the project already has 1000 resources; confirm both are rejected before storage changes.
- [ ] Replace and detach an image; confirm the asset library and usage counts update.
- [ ] Confirm referenced images cannot be deleted and unused images can be deleted.
- [ ] Remove an unused image, use Undo to restore it before leaving the editor, then remove it again, save and leave; confirm only the explicitly removed blob is deleted.
- [ ] Rename an image and confirm its name survives reload.
- [ ] Export a project containing images; import it into a clean browser profile.
- [ ] On Android Chrome, export a project with images and confirm the downloaded file opens correctly; verify the temporary download URL remains available long enough for the browser to begin the download.
- [ ] Export with assets near and above the 80 MB encoded limit; confirm oversized exports are rejected during preflight before Base64 encoding begins.
- [ ] Confirm imported image IDs are remapped and every image still renders.
- [ ] Attempt an invalid or incomplete bundle; confirm import fails without leaving partial project or asset records.
- [ ] Import a legacy project without an embedded assets array; confirm backward compatibility and missing-image placeholders where applicable.

## D. Saving, recovery and offline behavior

- [ ] Edit a project and wait for autosave; confirm the save indicator returns to Saved.
- [ ] Make another edit while a save is in progress; confirm the newer revision is persisted.
- [ ] Trigger manual save while autosave is pending; confirm no conflicting writes occur.
- [ ] Simulate a storage failure if practical; confirm the editor reports failure and does not falsely show Saved.
- [ ] Navigate Back with unsaved changes; confirm it waits for save and remains in the editor if saving fails.
- [ ] Simulate asset deletion failure while leaving the editor; confirm the editor stays open, reports the cleanup failure and retries only failed deletions on the next Back attempt.
- [ ] Refresh or close the tab with unsaved changes; confirm the browser offers its native leave-page warning.
- [ ] Install the PWA, open it once online, then test app-shell loading offline.
- [ ] Confirm local project data remains device/browser scoped and is not presented as cloud sync.

## E. Theme, responsive and accessibility checks

- [ ] Switch between light and dark themes from the dashboard; confirm all workspace surfaces, text, controls, dialogs and menus remain readable.
- [ ] Switch themes from inside the visual editor; confirm the preference remains active when navigating back to the dashboard and reopening the editor.
- [ ] Reload the browser in dark mode; confirm the saved theme preference is restored.
- [ ] Confirm the phone canvas continues to represent the designed app screen and is not recolored by the NOVA workspace theme.
- [ ] Confirm theme controls expose clear accessible names for the destination theme.

- [ ] Verify narrow Android viewport (320–360 CSS px), common phone width, tablet and desktop layouts.
- [ ] Confirm no horizontal page overflow or clipped primary actions at 320, 360, 390 and 430 CSS px widths.
- [ ] At 320 CSS px, verify the editor title, theme/undo/redo/save controls, page actions and zoom controls remain reachable without horizontal scrolling.
- [ ] At 320 CSS px, open the inspector for text, container and image components; verify all inputs, sliders, image actions and nested-add controls fit the viewport.
- [ ] In both themes, verify disabled controls, missing-image placeholders, selected layer rows, focus rings and long notices remain distinguishable.
- [ ] Confirm unfinished workspace destinations in the dashboard rail are disabled and clearly identified as unavailable, not clickable no-op controls.
- [ ] Confirm the editor preview is clearly identified as a browser approximation rather than a live Android emulator.
- [ ] Confirm page tabs, component library, layer tree and asset library can be reached by touch scrolling.
- [ ] Confirm touch targets remain usable and safe-area spacing is respected.
- [ ] Navigate interactive controls with a keyboard and verify visible focus indicators.
- [ ] On the dashboard, verify project action buttons announce their expanded state and expose menu/menuitem semantics.
- [ ] Verify the create-project modal is announced as a modal dialog with its visible heading as the accessible name.
- [ ] Open the create-project modal, confirm focus moves inside it, Tab and Shift+Tab remain within the dialog, Escape closes it when creation is not in progress, and focus returns to the New project trigger.
- [ ] Verify project menus open with focus on the first action, close on outside pointer interaction or Escape, restore focus to the trigger on Escape, and support ArrowUp/ArrowDown/Home/End navigation.
- [ ] Verify dashboard success notices are politely announced and error notices are announced assertively.
- [ ] With a screen reader, confirm selected canvas elements expose their selected state, the active page tab is announced as the current page, and save/notification updates are announced without moving focus.
- [ ] Trigger a long validation message on a 320 CSS px viewport; confirm the notification wraps, stays within safe-area margins and its dismiss control remains reachable.
- [ ] Enable reduced motion and confirm nonessential motion is suppressed.

## Required technical checks

Run from the repository root after dependencies are installed:

```bash
pnpm test:core
pnpm typecheck
pnpm build
```

Record the browser/device, date, results and any reproducible defects before closing Phase 2. A successful TypeScript check or production build does not replace the browser/device checks above.

## Current verification status

The core verification suite and its package script are committed. The authoring workspace now supports persistent light/dark theme selection from both the dashboard and editor; theme preference is stored locally and does not alter the designed phone-screen appearance. The suite currently covers 25 assertion groups, including malformed imports, duplicate page/component/resource IDs, the 200-page, 5000-component and 64-level nesting limits, invalid SDK/version metadata, malformed routes/settings, unsupported image MIME types, malformed Base64 payloads and unreferenced bundled assets. The source changes, scripts and documentation have been re-fetched from GitHub and checked for the expected content. Dashboard refresh no longer performs a destructive orphan-asset sweep, avoiding cross-tab races with assets being added before their project reference is saved. Explicit project deletion still cleans up unshared assets. Export download URLs are retained for 30 seconds to better accommodate slower mobile download handling. Additional narrow-screen safeguards now constrain editor panels and page actions, improve 320–360 CSS px toolbar behavior, and strengthen dark-theme asset/disabled-state contrast. Project rename and deletion now distinguish a successful IndexedDB mutation from a later dashboard-refresh failure, preventing false messages that imply the saved operation itself failed. A source review also found and corrected percentage widths being applied both to the wrapper and its child, and changed the phone canvas to a fixed-height viewport so the page scrolling setting has an actual scroll boundary. These are source-level changes only; visual confirmation remains pending. The automated suite, workspace typecheck, production build, browser runtime and Android-device checks have not yet been executed in a verified environment. Phase 2 therefore remains **implemented but not yet verified/closed**.
