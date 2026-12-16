import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import type { Known } from './blocklist.ts'

export const executable = fileURLToPath(new URL('./Deepfall/Contents/MacOS/Deepfall', import.meta.url))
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
      if (app !== child) return
      child = undefined
      void ended().catch(() => ctx.logger.warn('悬浮窗关闭后无法确认已停稳。'))
    })
    return app
  }
  let child: ReturnType<typeof start> | undefined
  function send(message: object) {
    if (child?.stdin.writable) child.stdin.write(JSON.stringify(message) + '\n')
  }
  ctx.inject(['webServer'], scope => {
    if (process.platform !== 'darwin') return
    start()
    scope.effect(() => () => {
      const app = child
      send({ type: 'quit' })
      child = undefined
      app?.stdin.end()
    }, 'deepfall: stop floating panel')
  })
  return { send, names: (): ReadonlyMap<string, string> => names, apps: (): readonly Known[] => apps, context: (): Desk => desk, show: () => { if (!child) start(); send({type:'show'}) } }
}
