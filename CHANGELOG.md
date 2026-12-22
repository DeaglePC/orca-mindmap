# Changelog

All notable changes to **MindMap Studio** (`mindmap-studio`) are documented here.

## [0.1.2] - 2026-12-22

### Fixed
- Fixed vertical node overlap and unexpected 2-line wrapping on short depth-1 labels (such as `"New Idea"`) caused by CSS `box-sizing: border-box` borders (4px horizontal/vertical) and semi-bold/bold glyph widths not being accounted for in `src/core/layout.ts`.
- Unified typography, padding, border, icon, note, and multi-row tag metrics across `src/core/layout.ts`, `src/core/svg.ts`, `editor/main.ts`, and `editor/styles.css` via `getNodeMetrics()`, with conservative cross-OS (Windows Segoe UI / macOS SF Pro / PingFang SC / monospace) width estimation, CSS-aligned word wrapping, and generous subtree/sibling gaps.
- Added Canvas 2D active-font measurement plus a synchronous post-render DOM reconciliation pass (`offsetWidth`/`offsetHeight` -> `measuredSizes`) in `editor/main.ts`, guaranteeing zero vertical or horizontal overlap even when OS font metrics, emojis, or wrapped tag rows vary.
- Aligned standalone SVG export (`src/core/svg.ts`) with exact multi-line baselines, multi-row tag pills, note indicators, and bottom-aligned collapsed count badges in `org-down` layout so badges never collide with siblings.

### Tests
- Added regression tests reproducing the depth-1 `"New Idea"` balanced layout overlap, cross-layout (`balanced`, `logical-right`, `org-down`) pairwise AABB non-overlap (>= 8px clearance) & collapse-badge clearance stress tests, `measuredSizes` / custom `measureText` propagation tests, and `org-down` SVG export verification.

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
