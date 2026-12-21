# Changelog

All notable changes to **MindMap Studio** (`mindmap-studio`) are documented here.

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
