import { calculate, observe, openApp, program } from './desktop.ts'

// Like Freefall instant, match the entire request or leave it to the planner.
// Quoted text and the lines below a header are data, never command syntax.
export type Instant = {
  name: string
  args: Record<string, unknown>
  summary?: string
  observeOnly?: boolean
  atEnd?: boolean
  pending?: string[]
  waitMs?: number
  after?: Instant
}
type Recent = { title: string; text: string; pending?: string[] }

function count(n: string) {
  return Number(n) || '零一二三四五六七八九十'.indexOf(n.replace('两', '二'))
}

function desktop(command: string, quoted: string[], localizedId: (name: string) => string | undefined): Instant | undefined {
  const math = command.match(/^(?:仅用(?:内置\s*cua\s*)?电脑操作[，,]?\s*)?(?:打开|用|在|使用)?\s*(?:Mac\s*(?:自带的)?)?\s*(?:计算器|Calculator)(?:[（(]Calculator(?:[，,]\s*com\.apple\.calculator)?[）)])?(?:中|里)?[，,]?\s*(?:在标准模式下?)?\s*(?:计算|算一下|算出|算)?\s*(\d{1,6})\s*(加上?|减去?|乘以?|除以?|[+＋\-−x×*÷/])\s*(\d{1,6})(?:[，,]\s*(?:读回(?:显示)?结果|告诉我结果|不碰其他窗口|不查?看历史|不碰其他窗口、不查?看历史))*$/iu)
  if (math && !quoted.length) {
    const op = math[2].replace(/[加＋]上?/u,'+').replace(/[减−]去?/u,'-').replace(/[乘×x]以?/iu,'*').replace(/(?:除以|÷)/u,'/')
    // “甲除乙” can mean 乙 ÷ 甲. Only “除以” is unambiguous.
    if (op === '除' || (op === '/' && !Number(math[3]))) return
    const expression = math[1] + op + math[3]
    return { name: program, args: { code: calculate(expression), description: '操作计算器并核对读数' }, summary: '已操作计算器，请查看显示结果。' }
  }
  const open = command.match(/^(?:打开|切换到)\s*(.+)$/u)
  const target = open?.[1]
  const app = target === '\0' ? quoted.shift() : target
  if (!app || !/^[\p{L}\d][\p{L}\d &+.-]{0,59}$/u.test(app) || quoted.length) return
  if (target !== '\0' && /[并再或和的把将后]|打开|切换|点击|关闭|输入|文件|网页|窗口|\b(?:and|then|or|after)\b|\./iu.test(app)) return
  return { name: program, args: { code: openApp(localizedId(app) ?? app), description: '打开并核对应用窗口' }, summary: '已打开或切换到' + app + '。' }
}

function append(title: string, command: string, quoted: string[], body: string[]): Instant | undefined {
  const match = command.match(/^请?(?:先|再|继续)?(在?(?:文末|末尾))?(?:依次|逐行)?(?:另起(\d+|[一二两三四五六七八九十])行)?(追加|输入|写入|写)(?:这|以下|下面的?)?(?:(\d+|[一二两三四五六七八九十])[行段])?(?:文字|内容)?(\0(?:[和、]\0)*)?(?:，每[行段]各?单独输入一次)?(?:，不加引号)?((?:，|并)?(?:最后)?保存)?(?:，不用重开)?[：:]?$/u)
  if (!match) return
  const [, end, rows, verb, items, inline, saving] = match
  if (!end && !rows && verb !== '追加') return
  const lines = body.length ? body : quoted
  if (!lines.length || (body.length && quoted.length) || (!body.length && !inline)) return
  if ([rows, items].some(n => n && count(n) !== lines.length)) return
  const save = !!saving
  return { name: 'deepfall_append_lines', args: { title, lines, save }, summary: '已向' + title + '追加' + lines.length + '行并核对' + (save ? '，已发送保存指令。' : '。') }
}

function replace(title: string, command: string, quoted: string[], recent?: Recent, pendingTail = false): Instant | undefined {
  const change = command.match(/^(?:刚(?:刚)?(?:写好|输入|追加)的(.+?)也?改掉。)?(?:请)?(?:把|将)?(文末的?|末尾的?)?\0(?:原位)?(?:改成|改为|替换为|替换成|换成)\0(?:，不要([^，。]+)行)?(?:，其他(?:原文|内容)?(?:全部)?(?:保留|不变))?((?:，|并)?保存)?(?:，不用重开)?$/u)
  if (!change || quoted.length !== 2) return
  const [, field, end, cancelled, saving] = change
  const [oldText, newText] = quoted
  if (oldText === newText || (field && field !== oldText.split(/[：:]/u)[0])) return
  const save = !!saving
  const result: Instant = { name: 'deepfall_replace_text', args: { title, oldText, newText, save }, summary: '已在' + title + '原位替换并核对' + (save ? '，已发送保存指令。' : '。') }
  if (end || pendingTail) result.atEnd = true
  if (cancelled || pendingTail) {
    const pending = recent?.pending
    if (!result.atEnd || recent?.title !== title || recent.text !== oldText || !pending?.length) return
    if (cancelled) {
      const labels = cancelled.split(/[、和]/u)
      if (labels.length !== pending.length || !pending.every((line, i) => labels[i] && line.split(/[：:]/u)[0] === labels[i])) return
    }
    result.pending = pending
  }
  return result
}

export function instant(text: string, localizedId: (name: string) => string | undefined, recent?: Recent): Instant | undefined {
  if (/[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f]/u.test(text)) return
  const [header, ...body] = text.replace(/\r?\n$/u, '').split(/\r\n?|\n/u)
  const quoted: string[] = []
  const command = header.trim().replace(/^(?:请|帮我)\s*/u, '').replace(/。$/u, '')
    .replace(/「([^「」]+)」|“([^“”]+)”|"([^"]+)"/gu, (_, a, b, c) => { quoted.push(a ?? b ?? c); return '\0' })
  const doc = command.match(/^(?:仅用电脑操作)?(?:在|向|给)\s*(?:Mac\s*)?(?:文本编辑(?:（TextEdit）)?|TextEdit)(?:\s*的)?\s*(\0|[\p{L}\d_.-]+\.(?:txt|rtf))\s*(?:文稿|文件)?(?:中|里)?(?:操作)?[，,。]?\s*(?:不碰其他窗口。)?(?:保留(?:现有)?(?:全部)?(?:原文|内容)，)?(.+)$/iu)
  if (!doc) {
    if (body.length) return
    if (recent && quoted.length === 1 && /^不对[，,]/u.test(command)) {
      if (!recent.text || /[\r\n]/u.test(recent.text)) return
      const correction = command.replace(/^不对[，,]/u, '\0').replace(/ +/gu, '')
      return replace(recent.title, correction, [recent.text, ...quoted], recent, !!recent.pending?.length)
    }
    const shortcut = desktop(command, quoted, localizedId)
    if (shortcut) return shortcut
    // Only an explicit target and an imperative in the first clause justify
    // observing a window. Quoted material still cannot supply either one.
    const target = command.match(/^(?:在|把|将)\s*([\p{L}\d][\p{L}\d.&+-]{0,39}?(?: [a-zA-Z\d&+.-]{1,24}){0,3})\s*(?:里|中|的|\s)\s*([^，,。；;]+)/u)
    if (!target || /[?？吗]|能否|能不能|可否|可以|是否|怎么|如何|如果|假如|密码|密钥|验证码|口令|钥匙串|令牌|私钥|敏感|隐私|secret|token|password|keychain|bitwarden|keepass|deepfall/iu.test(command)) return
    const [, app, action] = target
    if (/[或与]|以及|当前|这个|那个|应用程序|窗口/u.test(app) || /[不别勿禁或]|还是|无需|避免|只看|假设|举例/u.test(action)) return
    if (!/切换|切到|点按|点击|选中|选择|输入|写入|显示|调到|调至|拖到|改成|改为|设置为|打开|查找|搜索/u.test(action)) return
    const id = localizedId(app)
    if (/password|keychain|bitwarden|keepass|deepfall/iu.test(id ?? '')) return
    const request = command.slice(target[0].length - action.length)
    const slider = request.match(/^([\p{L}\d ]{1,32}?)\s*滑块(?:调到|调至|拖到)最([左右])(?:边|端)?(?:[，,]其他不变)?$/u)
    const cell = request.match(/^(?:当前)?空白(?:表格|工作表)(?:的)?\s*([A-Z]{1,3}[1-9]\d{0,6})\s*(?:输入|写入)公式\s*=(\d{1,6})([+*/-])(\d{1,6})[，,]回车(?:确认)?[，,]不保存$/iu)
    const plan = slider ? { label: slider[1].trim(), right: slider[2] === '右' } :
      cell && (cell[3] !== '/' || Number(cell[4])) ? { cell: cell[1].toUpperCase(), expression: cell[2] + cell[3] + cell[4] } : undefined
    return { name: program, observeOnly: !plan, args: { code: observe(app, id, plan), description: plan ? '操作并核对指定控件' : '读取指定应用的窗口和控件' } }
  }
  const title = doc[1] === '\0' ? quoted.shift() : doc[1]
  if (!title?.trim() || title.includes('/')) return
  if (/\d +\d/u.test(doc[2])) return
  const action = doc[2].replace(/ +/gu, '').replace(/,/gu, '，')
  if (!body.length) {
    const wait = action.match(/^(.+保存)[，,。](?:然后)?等(?:待)?(\d{1,3})秒(?:让我(?:检查|看看))?[，,。](?:等完后)?(?:再|继续)(.+保存)$/u)
    if (wait && Number(wait[2]) > 0) {
      const split = wait[1].split('\0').length - 1
      const first = append(title, wait[1], quoted.slice(0, split), [])
      const after = append(title, wait[3], quoted.slice(split), [])
      if (first && after) return { ...first, waitMs: Number(wait[2]) * 1000, after }
      return
    }
    const change = replace(title, action, quoted, recent)
    if (change) return change
  }
  return append(title, action, quoted, body)
}
