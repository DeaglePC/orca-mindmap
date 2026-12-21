import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { afterEach, assert, describe, mockHost, mountWorker, test, type TestWorker } from 'orca/testing'
import { createDefaultDocument, parseMindMapText, serializeMindMap } from '../src/core/schema.ts'
import * as workerModule from '../src/worker.ts'

let tempDir: string | undefined
let worker: TestWorker | undefined

afterEach(async () => {
  if (worker) {
    await worker.deactivate()
    worker = undefined
  }
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true })
    tempDir = undefined
  }
})

function setupWorkspaceHost(workspacePath: string, settings?: Record<string, string>) {
  return mockHost({
    settings: {
      preferredAgent: 'claude',
      defaultTheme: 'orca-adaptive',
      defaultLayout: 'balanced',
      defaultLanguage: 'zh-CN',
      ...settings
    },
    results: {
      'workspace.readContext': {
        workspaceId: 'ws-1',
        branch: 'main',
        displayName: 'demo-workspace',
        terminals: []
      },
      'workspace.list': {
        workspaces: [
          {
            id: 'ws-1',
            kind: 'folder',
            name: 'demo-workspace',
            path: workspacePath,
            branch: 'main',
            hostId: 'local'
          }
        ],
        truncated: false
      },
      'agent.launch': { terminalId: 'term-ai-42' },
      'editor.open': { opened: true },
      'notifications.show': { delivered: true }
    }
  })
}

describe('Trusted Worker: AI Collaboration & Commands', () => {
  test('returns workspace info and plugin settings cleanly with zero refusals', async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orca-mindmap-test-'))
    const host = setupWorkspaceHost(tempDir, { preferredAgent: 'codex', defaultTheme: 'neon-dark' })
    worker = await mountWorker(workerModule, { host })

    const info = await worker.request('workspace.info')
    assert.equal(info.workspaceId, 'ws-1')
    assert.equal(info.settings.preferredAgent, 'codex')
    assert.equal(info.settings.defaultTheme, 'neon-dark')
    assert.deepEqual(worker.refusals, [])
  })

  test('dispatches AI collaboration prompt to configured Orca agent for matched .mindmap.json file', async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orca-mindmap-test-'))
    const doc = createDefaultDocument('Product Vision')
    const filePath = path.join(tempDir, 'vision.mindmap.json')
    fs.writeFileSync(filePath, serializeMindMap(doc), 'utf8')

    const host = setupWorkspaceHost(tempDir, { preferredAgent: 'antigravity', defaultLanguage: 'zh-CN' })
    worker = await mountWorker(workerModule, { host })

    const res = await worker.request(
      'ai.collaborate',
      {
        action: 'beautify',
        selectedNodeId: 'n-goals',
        document: doc
      },
      { panel: 'mindmap-editor' }
    )

    assert.equal(res.dispatched, true)
    assert.equal(res.agent, 'antigravity')
    assert.equal(res.terminalId, 'term-ai-42')
    assert.equal(res.relativePath, 'vision.mindmap.json')

    const launchCalls = host.callsOf('agent.launch') as Array<{
      workspaceId: string
      agent: string
      prompt: string
    }>
    assert.equal(launchCalls.length, 1)
    assert.equal(launchCalls[0].workspaceId, 'ws-1')
    assert.equal(launchCalls[0].agent, 'antigravity')
    assert.match(launchCalls[0].prompt, /vision\.mindmap\.json/)
    assert.match(launchCalls[0].prompt, /n-goals/)

    assert.equal(worker.posts.length, 1)
    assert.equal(worker.posts[0].event, 'ai.dispatched')
    assert.deepEqual(worker.refusals, [])
  })

  test('executes mindmap.new and mindmap.importMarkdown commands and opens generated files in Orca', async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orca-mindmap-test-'))
    const host = setupWorkspaceHost(tempDir, {
      defaultTheme: 'editorial-paper',
      defaultLayout: 'org-down'
    })
    worker = await mountWorker(workerModule, { host })

    const createdMsg = await worker.command('mindmap.new', { title: 'Sprint Architecture' })
    assert.match(String(createdMsg), /sprint-architecture\.mindmap\.json/)

    const createdPath = path.join(tempDir, 'sprint-architecture.mindmap.json')
    assert.ok(fs.existsSync(createdPath))
    const createdDoc = parseMindMapText(fs.readFileSync(createdPath, 'utf8'))
    assert.equal(createdDoc.theme, 'editorial-paper')
    assert.equal(createdDoc.layout, 'org-down')

    const importedMsg = await worker.command('mindmap.importMarkdown', {
      name: 'release-notes',
      markdown: '# Release 1.0\n## Highlights\n- Native XMind export\n- AI Beautify'
    })
    assert.match(String(importedMsg), /release-notes\.mindmap\.json/)

    const importedPath = path.join(tempDir, 'release-notes.mindmap.json')
    assert.ok(fs.existsSync(importedPath))
    const importedDoc = parseMindMapText(fs.readFileSync(importedPath, 'utf8'))
    assert.equal(importedDoc.root.text, 'Release 1.0')
    assert.equal(importedDoc.root.children[0].children.length, 2)

    assert.equal(host.callsOf('editor.open').length, 2)
    assert.deepEqual(worker.refusals, [])
  })
})
