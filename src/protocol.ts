import type { AiActionKind } from './core/beautify.ts'
import type { MindMapDocument, MindMapLayoutId, MindMapThemeId } from './core/schema.ts'

export interface AiCollaborateInput {
  action: AiActionKind
  selectedNodeId?: string
  customInstruction?: string
  document: MindMapDocument
  language?: 'zh-CN' | 'en'
  agentOverride?: string
}

export interface AiCollaborateOutput {
  dispatched: boolean
  agent: string
  terminalId?: string
  relativePath: string | null
  message: string
  promptPreview: string
}

export interface MindMapStudioSettings {
  preferredAgent: string
  defaultTheme: MindMapThemeId
  defaultLayout: MindMapLayoutId
  defaultLanguage: 'zh-CN' | 'en'
}

export interface WorkspaceInfoOutput {
  workspaceId: string | null
  workspaceName: string | null
  branch: string | null
  settings: MindMapStudioSettings
}

declare module 'orca' {
  interface PluginRequests {
    'ai.collaborate': {
      input: AiCollaborateInput
      output: AiCollaborateOutput
    }
    'workspace.info': {
      input: Record<string, never> | undefined
      output: WorkspaceInfoOutput
    }
  }

  interface PluginPanelEvents {
    'ai.dispatched': {
      action: AiActionKind
      agent: string
      relativePath: string | null
      terminalId?: string
    }
  }
}
