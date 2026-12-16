import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'

const executable = fileURLToPath(new URL('./Deepfall/Contents/MacOS/Deepfall', import.meta.url))
type Message = { action: string, id?: string, text?: string }

// A private pipe belongs to exactly one local helper. No listening socket,
// web token, model credentials or desktop handles go to the floating panel.
export function installPanel(ctx: Context, receive: (message: Message) => Promise<void>, ended: () => Promise<void>) {
  let names = new Map<string,string>()
  function start() {
    if (process.platform !== 'darwin') throw Error('顶部悬浮窗仅适用于 Mac。')
    const env = Object.fromEntries(['HOME','PATH','TMPDIR','USER','LANG','LOGNAME','__CF_USER_TEXT_ENCODING']
      .map(key => [key, process.env[key]]))
    const app = spawn(executable, [], { stdio: ['pipe', 'pipe', 'ignore'], env })
    child = app
    app.stdin.on('error', () => { if (child === app) app.kill() })
    app.once('error', e => ctx.logger.warn('Deepfall 面板未启动：%s', e.message))
    const lines = createInterface({ input: app.stdout, crlfDelay: Infinity })
    lines.on('line', line => {
      if (child !== app) return
      let msg: Message
      try { msg = JSON.parse(line) } catch { return }
      if (typeof msg?.action !== 'string') return
      if (msg.action === 'names' && msg.text) {
        names = new Map(Object.entries<string>(JSON.parse(msg.text)))
        return
      }
      if (msg.action === 'approve' || msg.action === 'deny') {
        if (pending && pending.id === msg.id) pending.finish(msg.action === 'approve')
        return
      }
      void receive(msg).catch(error => {
        if (child === app) send({ type: 'error', text: error instanceof Error ? error.message : '操作未完成。' })
      })
    })
    app.once('close', () => {
      lines.close()
      if (app !== child) return
      child = undefined
      pending?.finish(false)
      void ended().catch(() => ctx.logger.warn('悬浮窗关闭后无法确认已停稳。'))
    })
    return app
  }
  let child: ReturnType<typeof start> | undefined
  let pending: { id: string, finish(allowed: boolean): void } | undefined
  function send(message: object) {
    if (child?.stdin.writable) child.stdin.write(JSON.stringify(message) + '\n')
  }
  function approve(text: string, signal?: AbortSignal, type: 'ask' | 'firstUse' = 'ask') {
    if (pending || !child?.stdin.writable || signal?.aborted) return Promise.resolve(false)
    const id = randomUUID()
    return new Promise<boolean>(resolve => {
      const abort = () => finish(false)
      function finish(allowed: boolean) {
        if (pending?.id !== id) return
        pending = undefined
        signal?.removeEventListener('abort', abort)
        send({ type: 'dismiss' })
        resolve(allowed)
      }
      pending = { id, finish }
      signal?.addEventListener('abort', abort, { once: true })
      send({ type, id, text })
    })
  }
  ctx.inject(['webServer'], scope => {
    if (process.platform !== 'darwin') return
    start()
    scope.effect(() => () => {
      pending?.finish(false)
      const app = child
      send({ type: 'quit' })
      child = undefined
      app?.stdin.end()
    }, 'deepfall: stop floating panel')
  })
  return { send, approve, names: (): ReadonlyMap<string, string> => names, show: () => { if (!child) start(); send({type:'show'}) } }
}
