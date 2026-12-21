# Changelog

All notable changes to **MindMap Studio** (`mindmap-studio`) are documented here.

## [0.1.1] - 2026-12-22

### Fixed
- Fixed **Export Mind Map** popover (`#popover-export`) always rendering visible on load and refusing to hide because `.mm-popover-export { display: flex; }` overrode the browser UA `[hidden]` rule. Added global `[hidden] { display: none !important; }` and explicit `.mm-popover[hidden]` / `.mm-modal-backdrop[hidden]` safeguards in `editor/styles.css`.
- Audited and unified all editor popovers (`#popover-ai`, `#popover-export`) and modals (`#modal-markdown`) via `editor/overlays.ts`:
  - Guaranteed hidden-by-default initial state and synchronized `aria-expanded` / `aria-pressed` attributes.
  - Enforced mutual exclusion across popovers and modals so opening one cleanly closes any other.
  - Fixed outside-click dismissal when clicking canvas nodes or trigger child SVG/span icons via capture-phase document `mousedown` + `click` handling.
  - Fixed `Escape` dismissal when focus is inside the Import Markdown textarea or the AI Custom Instruction input, and added click-on-backdrop dismissal for the Import Markdown modal.
  - Added viewport boundary clamping and scroll limits (`max-width`, `max-height`, dynamic horizontal clamping) so popovers and modals stay within narrow or short Orca panes.

### Tests
- Added `tests/overlays.test.ts` regression suite verifying CSS `[hidden]` enforcement, HTML initial-hidden attributes, trigger toggling, mutual exclusion, outside click / backdrop dismissal, `Escape` handling, and viewport clamping.

## [0.1.0] - 2026-12-22

### Added
- Custom editor (`*.mindmap.json`) with bidirectional `orca.document.session()` sync, ID-based 3-way conflict merging, live external AI edit highlighting, and in-editor Undo/Redo stack.
- New File contribution (`Mind Map` `.mindmap.json`) and command palette actions (`MindMap Studio: New Mind Map`, `MindMap Studio: Import Markdown as Mind Map`).
- 3 built-in layouts: Balanced Mind Map, Logical Tree, and Top-Down Org Chart with CJK + Latin text measurement.
- 5 built-in themes: Orca Adaptive (live light/dark tokens), Executive Minimal, Tech Blueprint, Editorial Paper, and Neon Dark.
- Interactive canvas with pan, zoom, fit-to-view, focus, live search/filter, inline editing, drag-and-drop reparenting/reordering, collapsible branches, and Node Inspector (notes, emoji icons, tags, branch colors).
- Human + AI Collaboration popover (`AI Expand Branch`, `AI Deepen & Critique`, `AI Tighten Copy`, `AI One-Click Beautify`, `Custom AI Instruction`) dispatching directly to the user's configured Orca agent with zero extra API keys, plus deterministic `Local Instant Beautify`.
- Markdown outline importer (replace map or append under selected node).
- Multi-format export via `orca.files.saveAs`: native `.xmind` (pure-JS CRC32-verified ZIP workbook), `.mm` (FreeMind XML), `.md` (Markdown outline), `.svg` (standalone vector), and `.png` (2× HiDPI raster).
- Automated test coverage for editor sync, ZIP/XMind export, FreeMind/Markdown/SVG export, layout engine, local beautifier, and trusted worker handlers.
