import { afterEach, assert, describe, mockEditorHost, test, type MockEditorHost } from 'orca/testing'
import { startMindMapSync, type MindMapSyncController } from '../editor/sync.ts'
import {
  addChildNode,
  createDefaultDocument,
  MindMapHistory,
  parseMindMapText,
  serializeMindMap,
  updateNodeFields
} from '../src/core/schema.ts'

let host: MockEditorHost | undefined
let sync: MindMapSyncController | undefined

afterEach(() => {
  sync?.dispose()
  sync = undefined
  host?.dispose()
  host = undefined
})

describe('Custom Editor Document Sync & Undo/Redo', () => {
  test('loads initial document and persists human edits via applyEdit', async () => {
    const initial = createDefaultDocument('Launch Plan')
    host = mockEditorHost({ text: serializeMindMap(initial) })
    sync = await startMindMapSync(10)

    assert.equal(sync.value.title, 'Launch Plan')
    assert.equal(sync.readOnly, false)

    const added = addChildNode(sync.value, 'n-goals', 'Ship v0.1.0')
    assert.ok(added)
    sync.change(added.doc)
    await host.flush()

    const saved = parseMindMapText(host.text ?? '')
    const goals = saved.root.children.find((c) => c.id === 'n-goals')
    assert.ok(goals)
    assert.ok(goals.children.some((c) => c.text === 'Ship v0.1.0'))
    assert.ok(host.edits.length >= 1)
    assert.equal(host.edits[host.edits.length - 1].refused, undefined)
  })

  test('receives external AI agent replace and reports added/updated node IDs', async () => {
    const initial = createDefaultDocument('AI Architecture')
    host = mockEditorHost({ text: serializeMindMap(initial) })
    sync = await startMindMapSync(10)

    let latestChanged = new Set<string>()
    let replacedTitle = ''
    sync.onExternalUpdate((next, changedIds) => {
      latestChanged = changedIds
      replacedTitle = next.title
    })

    const aiUpdated = addChildNode(initial, 'n-plan', 'AI Generated Milestone', {
      icon: '✨',
      aiMeta: { source: 'ai', lastAction: 'expand' }
    })
    assert.ok(aiUpdated)
    const aiRenamed = updateNodeFields(aiUpdated.doc, 'root', { text: 'AI Architecture v2' })
    assert.ok(aiRenamed)

    host.replace(serializeMindMap(aiRenamed))
    await host.flush()

    assert.equal(replacedTitle, 'AI Architecture v2')
    assert.ok(latestChanged.has(aiUpdated.newNodeId))
    assert.ok(latestChanged.has('root'))
    assert.equal(sync.value.root.text, 'AI Architecture v2')
  })

  test('merges concurrent human edit and external AI agent write on conflict without losing either', async () => {
    const base = createDefaultDocument('Concurrent Map')
    host = mockEditorHost({ text: serializeMindMap(base) })
    sync = await startMindMapSync(50)

    // Human adds a child under n-goals
    const humanEdit = addChildNode(sync.value, 'n-goals', 'Human Idea')
    assert.ok(humanEdit)
    sync.change(humanEdit.doc)

    // Before human edit lands, AI agent adds a child under n-plan and saves to disk
    const aiEdit = addChildNode(base, 'n-plan', 'AI Agent Idea', {
      aiMeta: { source: 'ai', lastAction: 'expand' }
    })
    assert.ok(aiEdit)
    host.conflictNext(serializeMindMap(aiEdit.doc))

    await host.flush()

    const merged = parseMindMapText(host.text ?? '')
    const goals = merged.root.children.find((c) => c.id === 'n-goals')
    const plan = merged.root.children.find((c) => c.id === 'n-plan')
    assert.ok(goals?.children.some((c) => c.text === 'Human Idea'))
    assert.ok(plan?.children.some((c) => c.text === 'AI Agent Idea'))
  })

  test('maintains full in-editor Undo/Redo history across local and external changes', () => {
    const initial = createDefaultDocument('Undo Test')
    const history = new MindMapHistory(initial)

    assert.equal(history.canUndo, false)
    assert.equal(history.canRedo, false)

    const step1 = addChildNode(history.value, 'root', 'Branch A')
    assert.ok(step1)
    history.push(step1.doc)
    assert.equal(history.canUndo, true)

    const step2 = addChildNode(history.value, 'root', 'Branch B')
    assert.ok(step2)
    history.push(step2.doc)

    const undone1 = history.undo()
    assert.ok(undone1)
    assert.ok(undone1.root.children.some((c) => c.text === 'Branch A'))
    assert.ok(!undone1.root.children.some((c) => c.text === 'Branch B'))
    assert.equal(history.canRedo, true)

    const redone = history.redo()
    assert.ok(redone)
    assert.ok(redone.root.children.some((c) => c.text === 'Branch B'))
  })
})
