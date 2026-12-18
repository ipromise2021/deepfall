import { observe, openApp, program } from './desktop.ts'

// Like Freefall instant, match the entire request or leave it to the planner.
// Quoted text and the lines below a header are data, never command syntax.
export type Instant = {
  name: string
  args: Record<string, unknown>
  summary?: string
  observeOnly?: boolean
}

function desktop(command: string, quoted: string[], localizedId: (name: string) => string | undefined): Instant | undefined {
  const open = command.match(/^(?:打开|切换到)\s*(.+)$/u)
  const target = open?.[1]
  const app = target === '\0' ? quoted.shift() : target
  if (!app || !/^[\p{L}\d][\p{L}\d &+.-]{0,59}$/u.test(app) || quoted.length) return
  if (target !== '\0' && /[并再或和的把将后]|打开|切换|点击|关闭|输入|文件|网页|窗口|\b(?:and|then|or|after)\b|\./iu.test(app)) return
  return { name: program, args: { code: openApp(localizedId(app) ?? app), description: '打开并核对应用窗口' }, summary: '已打开或切换到' + app + '。' }
}

export function instant(text: string, localizedId: (name: string) => string | undefined): Instant | undefined {
  if (/[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f]/u.test(text)) return
  const [header, ...body] = text.replace(/\r?\n$/u, '').split(/\r\n?|\n/u)
  const quoted: string[] = []
  const command = header.trim().replace(/^(?:请|帮我)\s*/u, '').replace(/。$/u, '')
    .replace(/「([^「」]+)」|“([^“”]+)”|"([^"]+)"/gu, (_, a, b, c) => { quoted.push(a ?? b ?? c); return '\0' })
  if (body.length) return
  const shortcut = desktop(command, quoted, localizedId)
  if (shortcut) return shortcut
  // Only an explicit target and an imperative in the first clause justify
  // observing a window. Quoted material still cannot supply either one.
  const target = command.match(/^(?:在|把|将)\s*([\p{L}\d][\p{L}\d.&+-]{0,39}?(?: [a-zA-Z\d&+.-]{1,24}){0,3})\s*(?:里|中|的|\s)\s*([^，,。；;]+)/u)
  if (!target || /[?？吗]|能否|能不能|可否|可以|是否|怎么|如何|如果|假如|deepfall/iu.test(command)) return
  const [, app, action] = target
  if (/[或与]|以及|当前|这个|那个|应用程序|窗口/u.test(app) || /[不别勿禁或]|还是|无需|避免|只看|假设|举例/u.test(action)) return
  if (!/切换|切到|点按|点击|选中|选择|输入|写入|显示|调到|调至|拖到|改成|改为|设置为|打开|查找|搜索/u.test(action)) return
  const id = localizedId(app)
  if (/deepfall/iu.test(id ?? '')) return
  return { name: program, observeOnly: true, args: { code: observe(app, id), description: '读取指定应用的窗口和控件' } }
}
