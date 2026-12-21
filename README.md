# MindMap Studio for Orca

**Interactive mind mapping studio built natively for [Orca](https://orca.stably.ai), featuring Human + AI collaboration with your existing Orca agent (zero extra API keys), One-Click Beautify, 3 layouts, 5 themes, Markdown outline import, and native `.xmind` / FreeMind / Markdown / SVG / PNG export.**

> **中文简介**：专为 Orca 打造的开源思维导图插件（`mindmap-studio`）。原生支持 `*.mindmap.json` 自定义可视化编辑器与双向实时同步；零额外 API Key 直接调度工作区内的 Orca AI Agent（Claude / Codex / Antigravity / Gemini 等）完成**扩写分支、查漏补缺、精简提炼、一键美化加工**，并提供**本地即时美化**与原生 `.xmind` / `.mm` / `.md` / `.svg` / 2× `.png` 多格式导出。

![MindMap Studio Cover](assets/cover.png)

---

## Key Features

### 1. Interactive Canvas (100% Local, Zero Network Dependencies)
- **Canonical `*.mindmap.json` format**: Diff-friendly JSON schema with stable node IDs (`id`, `text`, `note`, `icon`, `tags[]`, `color`, `collapsed`, `aiMeta`, `children[]`).
- **3 Built-in Layouts**:
  - `balanced` — Balanced Mind Map (left + right around central root)
  - `logical-right` — Logical Tree (left-to-right hierarchy)
  - `org-down` — Top-down Org / Architecture Chart
- **5 Built-in High-Taste Themes**:
  - `orca-adaptive` — Live Orca `--orca-*` tokens with light & dark auto-adaptation
  - `executive-minimal` — Crisp monochrome cards with executive accent
  - `tech-blueprint` — Deep slate & cyan architectural drafting palette
  - `editorial-paper` — Warm archival paper & ink typography
  - `neon-dark` — High-contrast obsidian studio palette
- **Rich Editing**:
  - Pan, wheel-zoom, Fit to View, Focus Selected, live node Search/Filter
  - Double-click inline editing, drag-and-drop reparenting & sibling reordering
  - Collapsible branches with descendant count badges (`+N`)
  - Right-hand Node Inspector for notes, icons/emojis, tags, and branch colors
  - Full in-editor **Undo / Redo** stack (`Cmd/Ctrl+Z`, `Cmd/Ctrl+Shift+Z`)
- **Markdown Outline Import**: Paste Markdown headings (`#`), lists (`-`), and blockquotes (`>`) to replace the map or append directly under the selected node, or run `MindMap Studio: Import Markdown as Mind Map` from the command palette.

### 2. Human + AI Collaboration & One-Click Beautify
Open the **AI Collaborate** popover in the editor toolbar:
- **AI Expand Branch (扩写分支)** — Generate 3–6 concrete, non-generic child ideas under the selected node.
- **AI Deepen & Critique (查漏补缺)** — Add missing angles, risks, counterarguments, and real examples.
- **AI Tighten Copy (精简提炼)** — Tighten verbose headings into scannable phrases while moving detail into `note`.
- **AI One-Click Beautify (一键美化加工)** — Analyze topic & structure, pick the optimal theme & layout, assign coherent branch colors, icons & tags, and write back to `.mindmap.json`.
- **Custom AI Instruction (自定义指令)** — Free-form prompt scoped to the selected node or entire map.
- **Local Instant Beautify (本地即时美化)** — Deterministic zero-wait instant polish (auto theme/layout, semantic branch hues, icons, whitespace/label tightening) with full Undo support.

#### How Live Sync Works
1. Human edits persist via `orca.document.session()` with ID-based 3-way conflict merging (`mergeMindMaps`).
2. When you trigger an AI action, the trusted worker launches your configured Orca agent (`Settings -> Plugins -> MindMap Studio -> Preferred AI Agent`) with exact file path, target node ID, and strict schema instructions.
3. As soon as the agent saves the `.mindmap.json` file, the canvas updates live while preserving your camera pan/zoom and pulsing newly added or updated nodes.

### 3. Native `.xmind` & Multi-Format Export
Export directly via Orca's native Save dialog (`orca.files.saveAs`):
- **`.xmind`** — Standard XMind Zen / XMind 2020+ ZIP workbook (`content.json`, `manifest.json`, `metadata.json`) built with a zero-dependency pure-JS ZIP writer (CRC32 verified). Opens directly in XMind.
- **`.mm`** — Valid FreeMind XML (`<map version="1.0.1">`) with notes, colors, tags, and fold states.
- **`.md`** — Clean `#` / `-` Markdown outline compatible with XMind Markdown import, Markmap, and Obsidian.
- **`.svg`** — Standalone vector graphic with resolved colors & fonts for browsers, Figma, and Illustrator.
- **`.png`** — Crisp 2× High-DPI raster image rendered from the SVG.

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Tab` | Add child node under selected node |
| `Enter` | Add sibling node |
| `Double-click` / `F2` | Inline edit selected node text |
| `Delete` / `Backspace` | Delete selected node |
| `Space` | Collapse / Expand selected branch |
| `Alt + ↑` / `Alt + ↓` | Move node up / down among siblings |
| `Cmd/Ctrl + Z` | Undo |
| `Cmd/Ctrl + Shift + Z` / `Cmd/Ctrl + Y` | Redo |
| `Cmd/Ctrl + F` | Search / filter nodes |
| `Cmd/Ctrl + 0` | Fit mind map to viewport |
| `Drag node` | Drop onto center to reparent, or top/bottom edge to reorder |

---

## Declared Capabilities

MindMap Studio requests only the minimal capabilities needed for its features:

| Capability | Purpose |
| --- | --- |
| `workspace:read` | Identify the active workspace path so the worker can locate your `.mindmap.json` file for AI collaboration and Markdown import commands. |
| `workspace:write` | Open newly created or Markdown-imported `.mindmap.json` files directly in Orca's editor (`editor.open`). |
| `agent:launch` | Launch your configured Orca coding agent (`claude`, `codex`, `antigravity`, `gemini`, etc.) with structured prompts for AI collaboration actions. |
| `settings:own` | Store and read MindMap Studio settings (preferred agent, default theme, default layout, AI language). |
| `notifications:show` | Show brief status notifications when AI tasks are dispatched or mind maps are created. |

No network requests are made from the editor frame, and no external API keys are required.

---

## Development & Local Testing

```bash
# 1. Generate Orca plugin TypeScript typings
orca plugin types .

# 2. Validate manifest, assets, and API surface usage
orca plugin validate . --json

# 3. Run automated test suite (editor sync, .xmind ZIP, exporters, layout, worker)
orca plugin test . --json

# 4. Run static & worker checks
orca plugin check . --json

# 5. Load into Orca for local development (review capabilities before approving)
orca plugin dev load . --json

# 6. Open the bundled sample mind map in Orca
orca plugin open local.mindmap-studio --editor examples/demo.mindmap.json
```

---

## License

MIT © [Patrick Du (DeaglePC)](https://github.com/DeaglePC)
