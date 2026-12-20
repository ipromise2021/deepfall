// Offline checks of the shared src/ on a simulated Windows (process.platform = 'win32'), and that the Mac
// branch is untouched. Bundles each module with the repository's own esbuild; nothing touches a real desktop.
// Run from the repository root: node --test native/windows/tests/src.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync, readFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
import { build } from 'esbuild'
import { nativeProtocol } from '@deepseek-ai/dsh-cua/native-schema'

const out = mkdtempSync(join(tmpdir(), 'df-src-'))
const calls = []
globalThis.__dfExecCalls = calls
// node:child_process is replaced, so a Windows path that still ran /usr/bin/getconf or plutil would show here.
const spy = { name: 'spy', setup(b) {
  b.onResolve({ filter: /^node:child_process$/ }, () => ({ path: 'cp', namespace: 'spy' }))
  b.onLoad({ filter: /.*/, namespace: 'spy' }, () => ({ contents: `
    const rec = (n) => (...a) => { globalThis.__dfExecCalls.push([n, a[0]]); throw Object.assign(Error('spawn blocked'), { code: 'ENOENT' }) }
    export const execFileSync = rec('execFileSync'), execFile = rec('execFile'), spawn = rec('spawn')`, loader: 'js' }))
} }
async function load(name, platform) {
  const file = join(out, `${name}-${platform}.mjs`)
  await build({ entryPoints: [`src/${name}.ts`], bundle: true, platform: 'node', format: 'esm', outfile: file, plugins: [spy], logLevel: 'silent',
    // Each bundle sees one platform: the module-level `win` is decided at load.
    banner: { js: `Object.defineProperty(process, 'platform', { value: ${JSON.stringify(platform)}, configurable: true });` } })
  return import(pathToFileURL(file).href)
}
const real = process.platform
const ctx = () => ({ get: () => undefined, logger: { warn() {}, info() {} }, effect() {} })

test('Windows tools: no Apple tools, no office engine, PowerShell in the foreground', async () => {
  const win = await load('control', 'win32')
  assert.deepEqual([...win.open].sort(), ['pwsh', 'read', 'read_image', 'web_fetch', 'web_search'])
  const mac = await load('control', 'darwin')
  assert.equal(mac.open.size, 11)
  assert.ok(mac.open.has('apple_schedule') && mac.open.has('apple_wallpaper') && mac.open.has('bash'))
  Object.defineProperty(process, 'platform', { value: real })
})

test('Windows read-back reuses the selected app object; the Mac keeps its pid selection', async () => {
  const win = await load('control', 'win32')
  const w = win.refresh('Notepad', 'h1', 'w1', false, 0)
  assert.match(w, /globalThis\.dfApps\?\.\[appHandle\]/)
  assert.doesNotMatch(w, /a\.isRunning && a\.pid/)
  assert.doesNotMatch(w, /目标应用已退出运行/)
  const mac = await load('control', 'darwin')
  const m = mac.refresh('Notepad', 'h1', 'w1', false, 0)
  assert.match(m, /cua\.getApp\(String\(alive\[0\]\.pid\)\)/)
  assert.doesNotMatch(m, /dfApps/)
  Object.defineProperty(process, 'platform', { value: real })
})

test('Windows rules are smaller than the Mac fixed input of 8,020 bytes', async () => {
  const { winGuidance, winHelpers } = await load('win', 'win32')
  assert.ok(Buffer.byteLength(winGuidance) < 8020, String(Buffer.byteLength(winGuidance)))
  assert.doesNotMatch(winGuidance, /apple_|⌘|osascript|mdfind|DSH_OFFICE|document_render/)
  assert.match(winHelpers, /cua\.getApp = async/)
  Object.defineProperty(process, 'platform', { value: real })
})

test('The block list matches a picked Windows app by its id and name, also in PowerShell', async () => {
  const { installBlocklist } = await load('blocklist', 'win32')
  const list = installBlocklist(ctx(), () => [], () => {})
  await list.ready
  const exe = 'C:\\Program Files\\WPS\\office6\\wps.exe'
  await list.add('WPS Office', exe)
  assert.ok(list.check({ method: 'getApp', params: { selector: exe } }))
  assert.ok(list.blocked({ name: 'wps office' }))
  assert.equal(list.blocked({ name: '记事本' }), undefined)
  assert.ok(list.mentioned(`Start-Process "${exe}"`))
  assert.equal(list.mentioned('Get-ChildItem C:\\Users'), undefined)
  assert.ok(list.mentioned('Start-Process app.deepfall.panel'))
  const mac = (await load('blocklist', 'darwin')).installBlocklist(ctx(), () => [], () => {})
  await mac.ready
  await mac.add('WPS Office', 'cn.wps.Office')
  assert.equal(mac.mentioned('Start-Process cn.wps.Office'), undefined)
  assert.ok(mac.mentioned('open -b cn.wps.Office'))
  Object.defineProperty(process, 'platform', { value: real })
})

test('Settings find keeps DSH apps named displayName (Windows) or name (Mac), and the pick can be added and removed', async () => {
  const { installBlocklist, pickApps } = await load('blocklist', 'win32')
  const exe = 'C:\\Windows\\System32\\calc.exe'
  const found = pickApps([{ id: exe, displayName: '计算器', identity: null, isRunning: false }, { id: 'com.apple.calculator', name: 'Calculator' },
    { id: 'x' }, { displayName: 'no id' }, null, 'calc'])
  assert.deepEqual(found, [{ id: exe, name: '计算器' }, { id: 'com.apple.calculator', name: 'Calculator' }])
  assert.deepEqual(pickApps(undefined), [])
  assert.equal(pickApps(Array.from({ length: 80 }, (_, i) => ({ id: `a${i}`, displayName: `A${i}` }))).length, 50)
  const list = installBlocklist(ctx(), () => [], () => {})
  await list.ready
  await list.add(found[0].name, found[0].id)
  assert.ok(list.check({ method: 'getApp', params: { selector: exe } }))
  assert.ok(list.blocked({ name: '计算器' }))
  await list.remove(found[0].id)
  assert.equal(list.check({ method: 'getApp', params: { selector: exe } }), undefined)
  assert.deepEqual(list.list(), [])
  Object.defineProperty(process, 'platform', { value: real })
})

// index.ts starts a clean session when the list it opened with is no longer the list: every real change is a new
// array, a repeated add is not, so an app taken off the list is not refused from the old conversation.
test('A block list change, and only a real one, gives the list a new identity for stale()', async () => {
  for (const platform of ['win32', 'darwin']) {
    const list = (await load('blocklist', platform)).installBlocklist(ctx(), () => [], () => {})
    await list.ready
    const opened = list.list()
    assert.equal(list.list(), opened)
    await list.add('计算器', 'calc.exe')
    const added = list.list()
    assert.notEqual(added, opened)
    await list.add('计算器', 'calc.exe')
    assert.equal(list.list(), added)
    await list.remove('calc.exe')
    assert.notEqual(list.list(), added)
    assert.deepEqual(list.list(), [])
  }
  Object.defineProperty(process, 'platform', { value: real })
})

// The helper's own admission: DSH's native wire schema (the generator the helpers are built from) and,
// where it is installed (macOS only), the Mac helper's shipped copy, checked with a JSON Schema validator.
test('Every request Deepfall sends straight to the CUA helper passes the real native schema', async () => {
  const Ajv = createRequire(import.meta.url)('ajv/dist/2020.js').default
  const shipped = 'node_modules/@deepseek-ai/dsh-cua-macos/native/protocol.schema.json'
  const schemas = [JSON.parse(nativeProtocol().json), ...existsSync(shipped) ? [JSON.parse(readFileSync(shipped, 'utf8'))] : []]
  const checks = schemas.map(s => new Ajv({ strict: false, allErrors: true }).compile(s))
  const sent = []
  const admit = (method, params) => { for (const ok of checks) assert.ok(ok({ id: String(sent.length), method, params }), method + ' ' + JSON.stringify(ok.errors)) }
  const { findAppsParams } = await load('blocklist', 'win32')
  for (const q of ['计算器', '  ', undefined]) admit('findApps', findAppsParams(q))
  assert.deepEqual(findAppsParams(' 记事本 '), { query: '记事本', maxAppMatches: 50 })
  assert.equal(checks[0]({ id: '0', method: 'findApps', params: { query: '记事本' } }), false)
  const { probeFrame } = await load('frame', 'win32')
  const replies = { listApps: [{ pid: 42, name: 'Notepad' }], getApp: { appHandle: 'h1' },
    listWindows: [{ windowId: 'w1', isOnScreen: true, bounds: { width: 800, height: 600 } }], screenshot: { data: 'x' } }
  assert.equal(await probeFrame(async (method, params) => { admit(method, params); sent.push(method); return replies[method] }, () => false), true)
  assert.deepEqual(sent, ['listApps', 'getApp', 'listWindows', 'screenshot'])
  Object.defineProperty(process, 'platform', { value: real })
})

test('Voice on Windows reads only the agreed folder and never runs getconf', async () => {
  const data = mkdtempSync(join(tmpdir(), 'df-data-'))
  process.env.DEEPFALL_DATA = data
  mkdirSync(join(data, 'tmp-voice'))
  calls.length = 0
  const { hear } = await load('voice', 'win32')
  const pcm = Buffer.alloc(3200)
  const header = Buffer.alloc(44)
  header.write('RIFF', 0); header.writeUInt32LE(36 + pcm.length, 4); header.write('WAVEfmt ', 8); header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22); header.writeUInt32LE(16000, 24); header.writeUInt32LE(32000, 28)
  header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34); header.write('data', 36); header.writeUInt32LE(pcm.length, 40)
  const path = join(data, 'tmp-voice', `deepfall-voice-${randomUUID()}.wav`)
  writeFileSync(path, Buffer.concat([header, pcm]))
  let got
  const speech = { resolve: x => x, transcribe: async ({ audio }) => { got = audio; return { text: ' 打开记事本 ' } } }
  assert.deepEqual(await hear(speech, path, new AbortController().signal), { text: '打开记事本' })
  assert.equal(got.length, 44 + pcm.length)
  assert.equal(existsSync(path), false)
  const outside = join(tmpdir(), `deepfall-voice-${randomUUID()}.wav`)
  writeFileSync(outside, Buffer.concat([header, pcm]))
  assert.ok('error' in await hear(speech, outside, new AbortController().signal))
  rmSync(outside, { force: true })
  assert.deepEqual(calls.filter(c => /getconf|plutil|defaults/.test(String(c[1]))), [])
  rmSync(data, { recursive: true, force: true })
  delete process.env.DEEPFALL_DATA
  Object.defineProperty(process, 'platform', { value: real })
})

test('Windows panel pipe: one JSON line per message, split writes joined, close ends the host gently', { timeout: 20000 }, async () => {
  const name = process.platform === 'win32' ? `\\\\.\\pipe\\deepfall-test-${randomUUID()}` : join(mkdtempSync(join(tmpdir(), 'df-pipe-')), 'p')
  let side
  const lines = []
  const server = createServer(s => { side = s; s.setEncoding('utf8'); s.on('data', d => lines.push(...d.split('\n').filter(Boolean))) })
  await new Promise(r => server.listen(name, r))
  process.env.DEEPFALL_PANEL_PIPE = name
  calls.length = 0
  const { installPanel } = await load('panel', 'win32')
  const got = []
  let ended = false, term = 0
  const onTerm = () => term++
  process.on('SIGTERM', onTerm)
  const panel = installPanel(ctx(), async m => { got.push(m) }, async () => { ended = true })
  await new Promise(r => { const t = setInterval(() => { if (side) { clearInterval(t); r() } }, 10) })
  side.write('{"action":"submit","te')
  side.write('xt":"打开记事本"}\n{"action":"stop"}\nnot json\n')
  panel.send({ type: 'status', phase: 'active' })
  await new Promise(r => setTimeout(r, 100))
  assert.deepEqual(got, [{ action: 'submit', text: '打开记事本' }, { action: 'stop' }])
  assert.deepEqual(lines.map(l => JSON.parse(l)), [{ type: 'status', phase: 'active' }])
  assert.equal(await panel.scan('x.png', new AbortController().signal, 800), undefined)
  side.end()
  await new Promise(r => setTimeout(r, 100))
  assert.ok(ended)
  assert.equal(term, 1)
  assert.deepEqual(calls.filter(c => /plutil|defaults|mkfifo|open/.test(String(c[1]))), [])
  process.off('SIGTERM', onTerm)
  server.close()
  delete process.env.DEEPFALL_PANEL_PIPE
  Object.defineProperty(process, 'platform', { value: real })
})

test.after(() => rmSync(out, { recursive: true, force: true }))
