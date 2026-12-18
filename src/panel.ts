import { execFile, execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { closeSync, constants, createReadStream, mkdtempSync, openSync, rmSync } from 'node:fs'
import { Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import type { Known } from './blocklist.ts'
import { expLog } from './exp-log.ts'

const bundle = fileURLToPath(new URL('./Deepfall.app', import.meta.url))
export const executable = join(bundle, 'Contents/MacOS/Deepfall')
type Message = { action: string, id?: string, text?: string }
export type Front = { name: string, id: string, pid: number }
// The user's foreground app and front-to-back windows, excluding Deepfall and
// the apps hosting it. A hint for the first observation, never a grant.
export type Desk = { frontmost?: Front, order: Front[] }

// A private pipe belongs to exactly one local helper. No listening socket,
// web token, model credentials or desktop handles go to the floating panel.
export function installPanel(ctx: Context, receive: (message: Message) => Promise<void>, ended: () => Promise<void>) {
  let names = new Map<string,string>()
  let apps: Known[] = []
  let desk: Desk = { order: [] }
  const scans = new Map<string, (text?: string) => void>()
  function start() {
    if (process.platform !== 'darwin') throw Error('顶部悬浮窗仅适用于 Mac。')
    // Launch Services starts Deepfall.app as its own responsible process, so the
    // microphone grant is Deepfall's, never node's or a terminal's. Two named
    // pipes in a private 0700 folder carry the JSON lines.
    const dir = mkdtempSync(join(tmpdir(), 'deepfall-panel-')), pipes = [join(dir, 'in'), join(dir, 'out')]
    execFileSync('/usr/bin/mkfifo', ['-m', '600', ...pipes])
    const stdin = new Socket({ fd: openSync(pipes[0], constants.O_RDWR), readable: false, writable: true })
    // On macOS a large panel write can fill the FIFO before a socket read
    // event fires. Keep a file read pending so the writer can finish the line.
    const stdout = createReadStream(pipes[1])
    // Its own session: closing the terminal that started the host never hangs it up.
    const app = Object.assign(spawn('/usr/bin/open', ['-n', '-W', '-a', bundle, '--stdin', pipes[0], '--stdout', pipes[1]],
      { stdio: 'ignore', detached: true }), { stdin, stdout })
    child = app
    app.once('error', e => ctx.logger.warn('Deepfall 面板未启动：%s', e.message))
    const lines = createInterface({ input: stdout, crlfDelay: Infinity })
    lines.once('error', () => ctx.logger.warn('Deepfall 面板通信中断。'))
    lines.on('line', line => {
      if (child !== app) return
      let msg: Message
      try { msg = JSON.parse(line) } catch { return }
      if (typeof msg?.action !== 'string') return
      if (/^(?:scan|clip)(?:Result|Error)$/.test(msg.action)) {
        if (msg.id) scans.get(msg.id)?.(msg.action === 'scanError' ? undefined : msg.text ?? '')
        return
      }
      if (msg.action === 'names' && msg.text) {
        names = new Map(Object.entries<string>(JSON.parse(msg.text)))
        return
      }
      if (msg.action === 'context' && msg.text) {
        const value = JSON.parse(msg.text) as { frontmost?: Front | null, order?: Front[] }
        desk = { frontmost: value.frontmost ?? undefined, order: Array.isArray(value.order) ? value.order : [] }
        return
      }
      if (msg.action === 'apps' && msg.text) {
        const list: unknown = JSON.parse(msg.text)
        if (Array.isArray(list)) apps = list.filter((a): a is Known => typeof a?.id === 'string' && typeof a?.name === 'string' && Array.isArray(a?.aliases))
        return
      }
      void receive(msg).catch(error => {
        if (child === app) send({ type: 'error', text: error instanceof Error ? error.message : '操作未完成。' })
      })
    })
    app.once('close', () => {
      lines.close()
      stdin.destroy()
      // Unblock a pending FIFO open if Launch Services failed before a writer attached.
      if (stdout.pending) {
        try { closeSync(openSync(pipes[1], constants.O_RDWR)) } catch {}
      }
      stdout.destroy()
      rmSync(dir, { recursive: true, force: true })
      for (const done of scans.values()) done()
      if (app !== child) return
      child = undefined
      void ended().catch(() => ctx.logger.warn('悬浮窗关闭后无法确认已停稳。'))
      // The panel is this headless host's only surface: without it, exit cleanly.
      process.kill(process.pid, 'SIGTERM')
    })
    return app
  }
  let child: ReturnType<typeof start> | undefined
  function send(message: object) {
    if (child?.stdin.writable) child.stdin.write(JSON.stringify(message) + '\n')
  }
  // Scan a screenshot in the resident helper, whose text models are already
  // warm; without it, the same scan in a one-off process. A timeout or stop
  // resolves undefined at once and drops any late answer.
  async function scan(path: string, signal: AbortSignal, timeoutMs: number): Promise<string | undefined> {
    if (signal.aborted) return
    if (!child?.stdin.writable) {
      expLog('scan-fallback')
      try { return (await promisify(execFile)(executable, ['scan', path], { timeout: timeoutMs, signal, maxBuffer: 1 << 16 })).stdout }
      catch { return }
    }
    return ask({ type: 'scan', path }, timeoutMs, signal)
  }
  // One numbered request to the helper; a timeout or stop resolves undefined at once.
  function ask(message: object, timeoutMs: number, signal?: AbortSignal): Promise<string | undefined> {
    const id = randomUUID()
    return new Promise(resolve => {
      const done = (text?: string) => {
        clearTimeout(timer)
        signal?.removeEventListener('abort', abort)
        scans.delete(id)
        resolve(text)
      }
      const abort = () => done()
      const timer = setTimeout(abort, timeoutMs)
      signal?.addEventListener('abort', abort, { once: true })
      scans.set(id, done)
      send({ ...message, id })
    })
  }
  // Clipboard delivery: '' once written, the helper's reason, or undefined when it never answered.
  const clip = (as: string, path: string) => child?.stdin.writable ? ask({ type: 'clip', as, path }, 4000) : Promise.resolve('悬浮窗未运行，无法使用剪贴板。')
  const clipRestore = () => send({ type: 'clipRestore' })
  if (process.platform === 'darwin') start()
  ctx.effect(() => () => {
    const app = child
    send({ type: 'quit' })
    child = undefined
    app?.stdin.end()
  }, 'deepfall: stop floating panel')
  return { send, names: (): ReadonlyMap<string, string> => names, apps: (): readonly Known[] => apps, context: (): Desk => desk, scan, clip, clipRestore }
}
