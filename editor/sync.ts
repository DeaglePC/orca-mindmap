import type { EditorContent, EditorSession } from 'orca/frame'
import {
  diffMindMaps,
  mergeMindMaps,
  parseMindMapText,
  serializeMindMap,
  type MindMapDocument
} from '../src/core/schema.ts'

export interface MindMapSyncController {
  readonly session: EditorSession<MindMapDocument>
  readonly value: MindMapDocument
  readonly readOnly: boolean
  change(next: MindMapDocument): void
  flush(): Promise<void>
  onExternalUpdate(handler: (next: MindMapDocument, changedIds: Set<string>) => void): {
    dispose(): void
  }
  dispose(): void
}

function decodeContent(content: EditorContent): MindMapDocument {
  if (content.kind === 'text') {
    return parseMindMapText(content.text)
  }
  const text = new TextDecoder().decode(content.bytes)
  return parseMindMapText(text)
}

function encodeContent(doc: MindMapDocument): EditorContent {
  return {
    kind: 'text',
    text: serializeMindMap(doc)
  }
}

/**
 * Starts bidirectional synchronization with Orca's custom editor document host
 * using `orca.document.session()`, complete with ID-based 3-way conflict merging
 * and external diff tracking for live AI agent edits.
 */
export async function startMindMapSync(debounceMs = 220): Promise<MindMapSyncController> {
  if (!orca.document) {
    throw new Error('orca.document is unavailable outside a custom editor frame')
  }

  const session = await orca.document.session<MindMapDocument>({
    decode: decodeContent,
    encode: encodeContent,
    merge: mergeMindMaps,
    debounceMs
  })

  let lastObserved = session.value
  const listeners = new Set<(next: MindMapDocument, changedIds: Set<string>) => void>()

  const replaceSub = session.onReplace((incoming) => {
    const changedIds = diffMindMaps(lastObserved, incoming)
    lastObserved = incoming
    for (const listener of listeners) {
      listener(incoming, changedIds)
    }
  })

  return {
    session,
    get value() {
      return session.value
    },
    get readOnly() {
      return session.readOnly
    },
    change(next: MindMapDocument) {
      lastObserved = next
      session.change(next)
    },
    flush() {
      return session.flush()
    },
    onExternalUpdate(handler) {
      listeners.add(handler)
      return {
        dispose() {
          listeners.delete(handler)
        }
      }
    },
    dispose() {
      replaceSub.dispose()
      listeners.clear()
      session.dispose()
    }
  }
}
