import * as fs from 'node:fs'
import * as path from 'node:path'
import type { OrcaWorkerApi } from 'orca/worker'
import './protocol.ts'
import type { AiCollaborateInput, AiCollaborateOutput, MindMapStudioSettings, WorkspaceInfoOutput } from './protocol.ts'
import { buildAiCollaborationPrompt } from './core/beautify.ts'
import { importMarkdownAsDocument } from './core/markdown.ts'
import {
  createDefaultDocument,
  isLayoutId,
  isThemeId,
  parseMindMapText,
  serializeMindMap,
  type MindMapDocument
} from './core/schema.ts'

const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', '.orca', 'build', '.next', 'coverage'])

async function readStudioSettings(orca: OrcaWorkerApi): Promise<MindMapStudioSettings> {
  const preferredAgentRaw = await orca.settings.get('preferredAgent')
  const defaultThemeRaw = await orca.settings.get('defaultTheme')
  const defaultLayoutRaw = await orca.settings.get('defaultLayout')
  const defaultLanguageRaw = await orca.settings.get('defaultLanguage')

  return {
    preferredAgent:
      typeof preferredAgentRaw === 'string' && preferredAgentRaw.trim().length > 0
        ? preferredAgentRaw.trim()
        : 'claude',
    defaultTheme: isThemeId(defaultThemeRaw) ? defaultThemeRaw : 'orca-adaptive',
    defaultLayout: isLayoutId(defaultLayoutRaw) ? defaultLayoutRaw : 'balanced',
    defaultLanguage: defaultLanguageRaw === 'en' ? 'en' : 'zh-CN'
  }
}

interface ActiveWorkspaceInfo {
  workspaceId: string
  workspaceName: string
  branch: string | null
  rootPath: string | null
}

async function resolveActiveWorkspace(orca: OrcaWorkerApi): Promise<ActiveWorkspaceInfo | null> {
  const context = await orca.host.call('workspace.readContext')
  if (!context || !context.workspaceId) {
    return null
  }
  let rootPath: string | null = null
  try {
    const listed = await orca.host.call('workspace.list')
    const match = listed.workspaces.find((w) => w.id === context.workspaceId)
    if (match?.path) {
      rootPath = match.path
    }
  } catch {
    rootPath = null
  }
  return {
    workspaceId: context.workspaceId,
    workspaceName: context.displayName,
    branch: context.branch ?? null,
    rootPath
  }
}

function collectFilesBySuffix(rootDir: string, suffix: string, maxDepth = 5, maxFiles = 120): string[] {
  const found: string[] = []
  const lowerSuffix = suffix.toLowerCase()

  const walk = (dir: string, depth: number): void => {
    if (depth > maxDepth || found.length >= maxFiles) return
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (found.length >= maxFiles) break
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name) && !entry.name.startsWith('.')) {
          walk(path.join(dir, entry.name), depth + 1)
        }
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith(lowerSuffix)) {
        found.push(path.join(dir, entry.name))
      }
    }
  }

  walk(rootDir, 0)
  return found
}

/**
 * Matches the open editor document back to its exact `.mindmap.json` path inside the active workspace.
 */
export function findMatchingMindMapFile(workspacePath: string, doc: MindMapDocument): string | null {
  if (!fs.existsSync(workspacePath)) return null
  const candidates = collectFilesBySuffix(workspacePath, '.mindmap.json')
  if (candidates.length === 0) return null

  let bestPath: string | null = null
  let bestScore = -1

  for (const absPath of candidates) {
    try {
      const raw = fs.readFileSync(absPath, 'utf8')
      const parsed = parseMindMapText(raw)
      let score = 0
      if (parsed.root.id === doc.root.id) score += 3
      if (parsed.title === doc.title) score += 4
      if (parsed.root.text === doc.root.text) score += 4
      if (parsed.updatedAt === doc.updatedAt) score += 6
      if (parsed.root.children.length === doc.root.children.length) score += 2
      if (score > bestScore) {
        bestScore = score
        bestPath = absPath
      }
    } catch {
      // Ignore unreadable or malformed candidate files
    }
  }

  if (bestPath && bestScore >= 3) {
    return path.relative(workspacePath, bestPath)
  }
  if (candidates.length === 1) {
    return path.relative(workspacePath, candidates[0])
  }
  return null
}

function makeUniqueFilename(workspacePath: string, baseSlug: string): string {
  const safe = baseSlug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'mindmap'

  let candidate = `${safe}.mindmap.json`
  let index = 1
  while (fs.existsSync(path.join(workspacePath, candidate))) {
    candidate = `${safe}-${index}.mindmap.json`
    index++
  }
  return candidate
}

const disposables: Array<{ dispose(): void }> = []

export default function activate(orca: OrcaWorkerApi): void {
  orca.log('MindMap Studio worker activated')

  disposables.push(
    orca.panels.handle('workspace.info', async (): Promise<WorkspaceInfoOutput> => {
      const [workspace, settings] = await Promise.all([
        resolveActiveWorkspace(orca),
        readStudioSettings(orca)
      ])
      return {
        workspaceId: workspace?.workspaceId ?? null,
        workspaceName: workspace?.workspaceName ?? null,
        branch: workspace?.branch ?? null,
        settings
      }
    })
  )

  disposables.push(
    orca.panels.handle(
      'ai.collaborate',
      async (input: AiCollaborateInput, ctx): Promise<AiCollaborateOutput> => {
        const settings = await readStudioSettings(orca)
        const workspace = await resolveActiveWorkspace(orca)
        const agent = input.agentOverride?.trim() || settings.preferredAgent
        const language = input.language ?? settings.defaultLanguage

        if (!workspace) {
          return {
            dispatched: false,
            agent,
            relativePath: null,
            message: 'No active Orca workspace detected. Open this file inside a workspace first.',
            promptPreview: ''
          }
        }

        const relativePath = workspace.rootPath
          ? findMatchingMindMapFile(workspace.rootPath, input.document)
          : null

        if (!relativePath) {
          return {
            dispatched: false,
            agent,
            relativePath: null,
            message:
              'Save this .mindmap.json file inside the workspace first (Cmd/Ctrl+S) so the Orca agent can edit it on disk.',
            promptPreview: ''
          }
        }

        const prompt = buildAiCollaborationPrompt({
          action: input.action,
          filePath: relativePath,
          language,
          document: input.document,
          selectedNodeId: input.selectedNodeId,
          customInstruction: input.customInstruction
        })

        const launched = await orca.host.call('agent.launch', {
          workspaceId: workspace.workspaceId,
          agent,
          prompt
        })

        orca.panels.post(
          'ai.dispatched',
          {
            action: input.action,
            agent,
            relativePath,
            terminalId: launched.terminalId
          },
          { panel: ctx.panel.id }
        )

        void orca.host
          .call('notifications.show', {
            title: 'MindMap Studio · AI Dispatched',
            body: `Launched ${agent} to update ${relativePath}`
          })
          .catch(() => {})

        orca.log(`Dispatched AI action "${input.action}" to ${agent} on ${relativePath}`)

        return {
          dispatched: true,
          agent,
          terminalId: launched.terminalId,
          relativePath,
          message: `Dispatched to ${agent} (${relativePath}) — canvas will live-sync on save`,
          promptPreview: prompt.slice(0, 220)
        }
      }
    )
  )

  disposables.push(
    orca.commands.register('mindmap.new', async (args) => {
      const workspace = await resolveActiveWorkspace(orca)
      if (!workspace || !workspace.rootPath) {
        return 'Open a local Orca workspace to create a new .mindmap.json file.'
      }
      const settings = await readStudioSettings(orca)
      const argObj = args && typeof args === 'object' ? (args as Record<string, unknown>) : {}
      const title =
        typeof argObj.title === 'string' && argObj.title.trim().length > 0
          ? argObj.title.trim()
          : 'New Mind Map'

      const relativePath = makeUniqueFilename(workspace.rootPath, title)
      const absPath = path.join(workspace.rootPath, relativePath)
      const doc = createDefaultDocument(title, settings.defaultTheme, settings.defaultLayout)
      fs.writeFileSync(absPath, serializeMindMap(doc), 'utf8')

      await orca.host.call('editor.open', {
        workspaceId: workspace.workspaceId,
        path: relativePath
      })

      void orca.host
        .call('notifications.show', {
          title: 'MindMap Studio',
          body: `Created ${relativePath}`
        })
        .catch(() => {})

      return `Created and opened ${relativePath}`
    })
  )

  disposables.push(
    orca.commands.register('mindmap.importMarkdown', async (args) => {
      const workspace = await resolveActiveWorkspace(orca)
      if (!workspace || !workspace.rootPath) {
        return 'Open a local Orca workspace to import Markdown as a mind map.'
      }
      const settings = await readStudioSettings(orca)
      const argObj = args && typeof args === 'object' ? (args as Record<string, unknown>) : {}

      let markdownText = typeof argObj.markdown === 'string' ? argObj.markdown : ''
      let baseName = typeof argObj.name === 'string' && argObj.name.trim() ? argObj.name.trim() : ''

      if (!markdownText.trim()) {
        // Discover the newest Markdown file in the workspace
        const mdFiles = collectFilesBySuffix(workspace.rootPath, '.md', 3, 40)
        if (mdFiles.length === 0) {
          return 'No .md files found in workspace. You can also paste Markdown inside any open MindMap Studio tab via Import MD.'
        }
        mdFiles.sort((a, b) => {
          try {
            return fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs
          } catch {
            return 0
          }
        })
        const chosen = mdFiles[0]
        markdownText = fs.readFileSync(chosen, 'utf8')
        baseName = baseName || path.basename(chosen, path.extname(chosen))
      }

      const doc = importMarkdownAsDocument(markdownText, {
        fallbackTitle: baseName || 'Imported Mind Map',
        theme: settings.defaultTheme,
        layout: settings.defaultLayout
      })

      const relativePath = makeUniqueFilename(workspace.rootPath, baseName || doc.title)
      const absPath = path.join(workspace.rootPath, relativePath)
      fs.writeFileSync(absPath, serializeMindMap(doc), 'utf8')

      await orca.host.call('editor.open', {
        workspaceId: workspace.workspaceId,
        path: relativePath
      })

      void orca.host
        .call('notifications.show', {
          title: 'MindMap Studio · Markdown Imported',
          body: `Created ${relativePath}`
        })
        .catch(() => {})

      return `Imported Markdown to ${relativePath}`
    })
  )
}

export function deactivate(): void {
  while (disposables.length > 0) {
    disposables.pop()?.dispose()
  }
}
