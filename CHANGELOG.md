# Changelog

Notable changes in each Notewell release. While the version is below 1.0, a minor version may change behavior.

## 0.10.0 — 2026-12-30

- **Backlog**: follows Backlog.md 2.1. Projects still on 1.x work as before; a project counts as 2.x once the 2.x CLI has upgraded it.
  - Tasks with questions (`backlog task ask`) can be edited again: they were shown read-only. Their questions and answers appear in the details and in search.
  - Changes record what the 2.x CLI records: when the status, assignee, labels or content last changed (`field_updated_at`), and status changes and checked items (`workflow_history`).
  - Moving a task to the final status while acceptance criteria or Definition of Done items are unchecked asks first.
  - Changing the assignees of an assigned task asks first.
  - The details show a task's decisions. Cards and list rows show how many questions wait for an answer.
- **Backlog**: an open board follows changes it missed before.
  - When `backlog/` or a folder in it is a link, changes made by the CLI or git show at once, not only after switching windows.
  - On Windows, a workspace opened with an upper-case drive letter (`code C:\work`) follows changes made outside VS Code.
  - Task files that change together with `config.yml` are read too.
- **Backlog**: matches the CLI in cases where it did not, in 1.x projects too.
  - A task that depends on an ID several task files have is shown as blocked, even when one of them is done.
  - Zero-padded IDs name the same task: `TASK-007` is `TASK-7`.
  - Status, label, type and priority names with brackets or braces (`QA [web]`), or ending in a backslash, are read from `config.yml`. One such status put the whole board on the default columns and refused status changes.
  - Tasks on an archived milestone show its title, and a milestone written by its number or title is grouped with its ID in the filter.

## 0.9.0 — 2026-11-24

- **Backlog**: follows Backlog.md 1.57.
  - Dates are written as the CLI writes them since 1.56.0 (UTC to the second, `2026-11-24T08:02:12Z`). Both this and the older form are shown in local time.
  - Changing a task's title renames its file to `<id> - <title>.md`, as the CLI does. An open editor follows the file, and undo restores the old name. If another file already has that name, the change is refused.
  - Label suggestions include the labels set in `config.yml`.
- **Backlog**: after VS Code restarts, a restored Backlog tab shows "Reading the Backlog.md project…" until the project is read, instead of a blank page. This could take a while for a large project on the first start after a reboot. A project that cannot be read at that moment is read once more before the tab closes.
- **Backlog**: the "Notewell Backlog" output channel logs how long reading the projects took.

## 0.8.6 — 2026-11-06

- Marketplace: the description and tags name Backlog.md and Obsidian, so searches for them find Notewell. The README opens with Backlog.md. The extension itself is unchanged.
- 0.8.1–0.8.6 changed only the Marketplace page, except 0.8.3 (Kanban scrolling).

## 0.8.5 — 2026-11-06

- Marketplace page: the extension's own description, tags and this change log. The extension itself is unchanged.

## 0.8.4 — 2026-11-06

- Marketplace page: the full README with screenshots. The extension itself is unchanged.

## 0.8.3 — 2026-11-02

- **Kanban**: the board scrolls inside the editor, so its horizontal scrollbar stays at the bottom of the window however long the lanes are. The scroll position is kept when the board redraws or the tab is hidden.

## 0.8.2 — 2026-11-02

- Marketplace package: commands and settings in Korean again. The extension itself is unchanged.

## 0.8.1 — 2026-11-02

- Marketplace page: icon and links. The extension itself is unchanged.

## 0.8.0 — 2026-11-02

First public release (preview).

### Obsidian

- **Kanban**: boards made with the Kanban community plugin open as boards. Check, add, edit (multi-line), move, duplicate and delete cards; reorder and rename lanes; card menu, date picker and full keyboard control; checkbox display and lane width per board, as Obsidian stores them; done lanes; new boards from the Explorer.
- **Links and attachments**: renaming or moving a note updates the links to it; pasted or dropped files are saved where Obsidian's attachment setting says; a Backlinks view; link previews on hover; **Ctrl+click** on a link to a missing note creates it.
- **Daily notes and templates**: open or create today's (or any date's) daily note and insert templates, the current date and time, with Obsidian's folders, date formats and templates, and English or Korean month and weekday names.
- **Canvas**: `.canvas` files open in a canvas view with groups, colors, edges, note and image cards. Move, resize and recolor cards and edit text cards.

### Backlog.md

- Board, list and detail views of a project's tasks in an editor tab. Drag cards to change their status or order; check acceptance criteria and Definition of Done items; edit fields, the description, plan, notes and final summary; add comments; filter and search.

### Everywhere

- Only the lines (or, in a canvas, the values) an action changes are rewritten, and the original tool keeps working on the same files. Edits go through the editor, so **Ctrl+Z** works.
- No runtime dependencies and no network access. English and Korean.
- VS Code's own settings stay untouched unless you turn on `notewell.kanban.rememberBoards`.
