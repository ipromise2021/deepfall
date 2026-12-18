// Local decisions use DSH's own tool. No additional desktop tool
// or window/element abstraction is exposed to the planner.
export const program = 'cua_run_code'

const incomplete = String.raw`/^\s*(Accessibility tree truncated|Window discovery incomplete|\[(Child list incomplete|One child could not be read))/m`

const windowTargets = String.raw`
  const windows = (await app.getWindows()).filter(w => w.isOnScreen && w.onCurrentSpace !== false)
  // Window lists also contain status items. Match the one AX window by
  // global bounds, without reading the contents of competing documents.
  let targets = windows, frames = []
  if (windows.length > 1 && caps.appLevelAccessibility) {
    const roots = await app.getAccessibilityTree({details:true, maxDepth:1})
    frames = roots.split("\n").filter(row => /^\s*- (?:\[\d+\] )?AX(?:Window|Sheet)\b/.test(row))
      .map(row => row.match(/ bounds=\[([^\]]+)\]$/)?.[1].split(",").map(Number))
    const frame = frames.length === 1 && frames[0]
    if (frame) targets = windows.filter(({bounds:b}) => [b.x,b.y,b.width,b.height].every((n,i) => n === frame[i]))
  }
`

// Defined once per sandbox before the first program. dfFind reads at most 400
// nodes and returns the whole tree, cleaned of per-row noise, whenever it fits.
// Past the limit it keeps, in order: header rows, focused and editable controls,
// rare keyword hits with their small container (a table row with its buttons),
// named controls inside the content area, then window chrome.
export const helpers = String.raw`
var dfBrief = (tree, keywords, maxChars) => {
  const max = Math.max(600, Number(maxChars) || 4000)
  const words = [].concat(keywords ?? []).map(k => String(k).toLowerCase()).filter(Boolean)
  const raw = String(tree).split("\n").filter(l => l.trim() && !/AXSecureTextField|密码|口令|验证码|密钥|password|passcode|secret|token/i.test(l))
  const depth = raw.map(l => l.match(/^\s*/)[0].length >> 1)
  const rows = raw.map((l, i) => " ".repeat(Math.min(depth[i], 10)) + l.trim()
    .replace(/ (?:expanded=false|selection=\[\d+,\d+\]|(?:value|selection)Writable=true|subrole=AX(?:Landmark\w+|EmptyGroup)|url="[^"]*")/g, "").slice(0, 160))
  const all = rows.join("\n")
  if (all.length <= max) return all
  const end = i => { let j = i + 1; while (j < rows.length && depth[j] > depth[i]) j++; return j }
  const parent = i => { for (let j = i - 1; j >= 0; j--) if (depth[j] < depth[i]) return j; return -1 }
  const texty = i => /"[^"]+"/.test(rows[i])
  const order = new Set([0, 1])
  rows.forEach((l, i) => { if (${incomplete}.test(l) || /\bfocused\b/.test(l) || /\bAX(?:TextField|SearchField|ComboBox|TextArea|PopUpButton|Slider|Incrementor)\b/.test(l)) order.add(i) })
  const hits = words.map(w => rows.flatMap((l, i) => l.toLowerCase().includes(w) && i > 1 ? [i] : [])).filter(h => h.length).sort((a, b) => a.length - b.length)
  for (const list of hits) for (const i of list) {
    let top = i
    for (let p = parent(top); p > 1 && end(p) - p <= 24; p = parent(p)) top = p
    if (list.length <= 3 && end(top) - top <= 24) { for (let j = top; j < end(top); j++) if (texty(j)) order.add(j) } else order.add(i)
  }
  const content = Math.max(0, rows.findIndex(l => /\bAXWebArea\b/.test(l)))
  const named = i => /^\s*- \[\d+\] AX(?:Button|Link|RadioButton|CheckBox|MenuButton|MenuItem|Tab)\b[^\n]*? "[^"]+"/.test(rows[i])
  rows.forEach((_, i) => { if (i >= content && named(i)) order.add(i) })
  rows.forEach((_, i) => { if (i < content && named(i)) order.add(i) })
  const note = "（全树 " + rows.length + " 行" + (${incomplete}.test(all) ? "，读取已按节点上限截断" : "") + "）"
  const keep = new Set()
  let used = note.length + 40
  for (const i of order) { const n = rows[i].length + 3; if (used + n <= max) { used += n; keep.add(i) } }
  let out = "", last = -1
  for (const i of [...keep].sort((a, b) => a - b)) { out += (rows.slice(last + 1, i).some((_, k) => texty(last + 1 + k)) ? "…\n" : "") + rows[i] + "\n"; last = i }
  return out + note + (keep.size < order.size ? " 另有 " + (order.size - keep.size) + " 个控件未列出。" : "")
}
var dfFind = async (target, keywords, maxChars, options) =>
  dfBrief(await target.getAccessibilityTree({ maxElements: 400, ...options }), keywords, maxChars)
// The tree alone serves the first step when it came back whole and its content
// (a browser's page, never its shell or the menu bar) shows the request: two of
// its words beyond the app's own name in text rows, with most leaf rows
// carrying text, or a focused field to type into and no blank leaf at all.
// Self-drawn windows (a canvas, an office suite's document area) fail both.
var dfEnough = (brief, words, appName) => {
  if (/\n（全树 \d+ 行/.test(brief) || ${incomplete}.test(brief)) return false
  const rows = brief.split("\n"), menu = rows.findIndex(l => /\bAXMenuBar/.test(l)), field = /\bAX(?:TextField|SearchField|ComboBox|TextArea)\b/
  const body = rows.slice(Math.max(2, rows.findIndex(l => /\bAXWebArea\b/.test(l)) + 1), menu < 0 ? rows.length : menu)
  const leaves = body.filter((l, i) => !(body[i + 1]?.search(/\S/) > l.search(/\S/)))
  const blank = leaves.filter(l => !field.test(l) && (/\bAX(?:Unknown|Image)\b/.test(l) || !/(?: |description=)"[^"]/.test(l))).length
  const text = body.filter(l => /\bAX(?:StaticText|TextArea|Link|Heading|Cell)\b/.test(l)).join("\n").toLowerCase()
  return blank * 2 < leaves.length && words.filter(w => !appName.toLowerCase().includes(w.toLowerCase()) && text.includes(w.toLowerCase())).length >= 2 ||
    !blank && body.some(l => field.test(l) && /\bfocused\b/.test(l))
}
// The opening read: target app, its one window and its tree with the request's
// words; a screenshot the post-execute scan reuses only when the tree is not enough.
var dfDiscover = async (head, aliases, front, order, words) => {
  const show = a => a.name + " | " + a.id + " | " + a.pid
  inspect("frontmost: " + (front ? show(front) : "未知") + "\nwindowOrder: " + JSON.stringify(order.map(show)))
  const caps = await cua.getCapabilities()
  if (caps.sessionLocked !== false || !caps.permissions.accessibility) return inspect(caps)
  // Name matching is only a hint; list every running app as well, so a
  // differently named target never costs Flash another listApps round.
  const apps = (await cua.listApps()).filter(a => a.isRunning)
  const candidates = apps.filter(a => aliases.some(([,id])=>id===a.id) ||
    a.displayName.length > 1 && head.includes(a.displayName.toLowerCase())).map(({id,pid,displayName})=>({id,pid,displayName}))
  inspect({candidates, running:apps.map(({id,pid,displayName})=>displayName + " | " + id + (pid ? " | " + pid : ""))})
  const named = apps.filter(a => a.pid && (aliases.some(([,id]) => id === a.id) || candidates.some(c => c.id === a.id)))
  // A stopped target or a short alias is not a reason to inspect another
  // application's document. Let Flash resolve the target from the app list.
  if (!named.length && (aliases.length || /打开|启动|切换到|进入|\b(?:open|launch|start|switch to)\b/iu.test(head))) return
  const match = named.length ? (named.length === 1 ? named[0] : undefined) : front && apps.find(a => a.pid === front.pid)
  if (!match || /deepfall/i.test(match.displayName + " " + match.id)) return
  const app = await cua.getApp(String(match.pid))
  ${windowTargets}
  // getWindows follows the window server's front-to-back order, so with several
  // document windows the first one carrying an AX window frame is the frontmost.
  const pick = targets.length === 1 ? targets[0] : windows.find(({bounds:b}) =>
    frames.some(f => f && [b.x,b.y,b.width,b.height].every((n,i) => n === f[i])))
  const list = windows.slice(0, 12).map(w => [w.windowId, w.title.slice(0, 100), w.bounds])
  if (!pick) return inspect({ dfApp: match.displayName, windows: list }), { app }
  const win = await app.getWindow(pick.windowId)
  const brief = await dfFind(win, words, 12000), shot = !dfEnough(brief, words, match.displayName)
  inspect("dfApp = 应用「" + match.displayName + "」的对象，dfWin = 窗口 " + pick.windowId + " 的对象，均可直接调用。" + (targets.length === 1 ? "" :
    "dfWin 是该应用最前面的窗口，下面只读了它；若用户原话指的是列表里的别的窗口，用 dfApp.getWindow(id) 切换：" + JSON.stringify(list)), brief)
  if (shot) try { inspect(await win.getScreenshot()) } catch { /* The tree alone still serves the first step. */ }
  inspect("现场已就绪：dfApp、dfWin 是可直接调用的应用和窗口对象（不是字符串），上面的编号来自刚读的控件树" + (shot ? "、坐标来自上面这张刚截的图" : "") +
    "，现在就能用，例如 await dfWin.click(\"编号\")" + (shot ? " 或 await dfWin.click([x, y])" : "；这个窗口控件树齐全，按编号操作，遇到树里没有的自绘区域再截图") +
    "。可用助手：dfFind(dfWin, [关键词]) 定位控件；dfMenu(dfApp, \"文件 > 另存为\") 后台触发菜单命令；dfDialog(dfApp, \"/绝对路径/文件名\") 一步填好系统存储或打开面板；" +
    "dfPasteFile(dfApp, \"/绝对路径\") 把临时目录里的图片或文件贴到已点好的插入位置。下一步直接操作，不要再截图、读树或检查变量。")
  return { app, win }
}
// Menu-bar direct invoke with fail-closed matching, after Cua Driver invoke_menu and Peekaboo MenuService (MIT).
// The Apple menu, recent-item lists, path-like titles and submenus over 30 items never reach the model.
var dfMenuRows = tree => {
  const rows = [], path = []; let base = -1, top = 0
  for (const line of tree.split("\n")) {
    const m = line.match(/^(\s*)- (?:\[(\d+)\] )?(AX\w+)(.*)$/); if (!m) continue
    const d = m[1].length >> 1
    if (m[3] === "AXMenuBar") { base = d; continue }
    if (base < 0 || m[3] === "AXMenu") continue
    if (d <= base) break
    const level = (d - base - 1) >> 1, title = m[4].match(/ "((?:[^"\\]|\\.)*)"/)?.[1]
    if (!level) top++
    path.length = level; path[level] = title ?? ""
    if (top > 1 && title) rows.push({ id: m[2], path: [...path], key: path.join("\n"), off: /^[^"]* disabled\b/.test(m[4]) || !m[2] })
  }
  const kids = new Map(rows.map(r => [r.key, 0]))
  for (const r of rows) { const p = r.path.slice(0, -1).join("\n"); if (kids.has(p)) kids.set(p, kids.get(p) + 1) }
  return rows.map(r => ({ ...r, kids: kids.get(r.key), hide: r.path.some((t, i) => /最近|recent|\/\S+\//i.test(t) || kids.get(r.path.slice(0, i).join("\n")) > 30) }))
}
var dfMenu = async (app, want, retried) => {
  const norm = s => String(s).trim().replace(/(?:…|\.{3})$/, "").replace(/\s*\(&?\w\)$/, "").replace(/&/g, "").toLowerCase()
  const tree = await app.getAccessibilityTree({ includeMenus: true, maxDepth: 8, maxElements: 6000 })
  const rows = dfMenuRows(tree), parts = String(want).split(">").map(norm).filter(Boolean)
  const show = r => r.path.join(" > ") + (r.off ? "（灰色）" : r.kids ? "（有子菜单）" : "")
  const hits = rows.filter(parts.length > 1 ? r => r.path.length === parts.length && r.path.every((t, i) => norm(t) === parts[i])
    : r => !r.hide && norm(r.path.at(-1)) === parts[0])
  if (hits.length !== 1) {
    // Wording differs ("另存为" vs "保存为…"): list the deepest matched parent's items, then substring matches, then the top menus.
    const under = k => rows.filter(r => !r.hide && r.path.length === k + 1 && r.path.slice(0, k).every((t, i) => norm(t) === parts[i]))
    let near = hits
    for (let k = parts.length - 1; !near.length && k > 0; k--) near = under(k)
    if (!near.length) near = rows.filter(r => !r.hide && parts.some(p => norm(r.path.at(-1)).includes(p)))
    if (!near.length) near = under(0)
    return inspect((hits.length ? "有 " + hits.length + " 个同名菜单项，请改用完整路径" : "没有找到菜单项「" + want + "」" +
      (/truncated \(maxElements/.test(tree) ? "（菜单没读全）" : "")) + "，未触发。候选：\n" + near.slice(0, 20).map(show).join("\n"))
  }
  const hit = hits[0], label = hit.path.join(" > ")
  // A native app in the background reports stale grey items: bring it forward once and read again.
  if (hit.off && !retried) { await app.activate(); return dfMenu(app, want, true) }
  if (hit.off) return inspect("「" + label + "」当前是灰色，未触发。常见原因：没有选中对象、没有打开文稿、有对话框挡着。")
  if (hit.kids) return inspect("「" + label + "」是子菜单，未触发。下一级：\n" + (rows.filter(r => !r.hide && r.path.length === hit.path.length + 1 &&
    r.key.startsWith(hit.key + "\n")).map(show).join("\n") || "（不列出，请给出完整路径）"))
  let done = (await app.invoke(hit.id)).dispatched
  if (!done) for (const a of (await app.listActions(hit.id)).filter(a => /^(?:AX)?(?:Press|Pick)$/.test(a))) if (!done) done = (await app.performAction(hit.id, a)).dispatched
  if (!done) throw Error("菜单项「" + label + "」没有派发成功，请读取窗口核对。")
  return inspect("已后台触发菜单「" + label + "」。窗口编号已更新，以下面的最新窗口变化为准。"), true
}
// Standard save and open panels by full path through Go to Folder, after Peekaboo DialogService file-dialog navigation (MIT).
// Paths under the protected user folders are never stat'ed here (that would raise the system folder prompt).
var dfDialog = async (app, path, menuPath) => {
  const fs = await import("node:fs/promises"), home = (await import("node:os")).homedir(), pause = ms => new Promise(r => setTimeout(r, ms))
  if (!/^\/(?!.*\/\.\.?(?:\/|$))/.test(path)) return inspect("dfDialog 需要绝对路径，未操作。")
  const guarded = ["Desktop", "Documents", "Downloads", "Library/Mobile Documents"].some(d => path.startsWith(home + "/" + d + "/"))
  const existed = !guarded && !!(await fs.stat(path).catch(() => undefined))
  if (!guarded && !existed && !(await fs.stat(path.replace(/\/[^/]*$/, "") || "/").catch(() => undefined))?.isDirectory())
    return inspect("目录不存在：" + path.replace(/\/[^/]*$/, "") + "，未发任何按键。")
  const read = () => app.getAccessibilityTree({ details: true, maxDepth: 6 }), panel = t => /\bid="(?:save|open)-panel"/.test(t)
  const fields = t => t.split("\n").filter(l => /^\s*- \[\d+\] AX(?:TextField|ComboBox)\b[^\n]*valueWritable=true/.test(l))
  let tree = await read()
  if (!panel(tree) && menuPath) {
    if (await dfMenu(app, menuPath) !== true) return
    for (let i = 0; i < 12 && !panel(tree = await read()); i++) await pause(250)
  }
  if (!panel(tree)) return inspect("没有打开的系统存储或打开面板（应用自绘的对话框请在对话框里直接操作），未发任何按键。")
  const before = fields(tree).length
  if (!(await app.pressKey("g", ["command", "shift"])).dispatched) throw Error("前往文件夹快捷键没有派发成功，请读取窗口核对。")
  let go
  for (let i = 0; i < 6 && !go; i++) { await pause(250); const f = fields(tree = await read()); go = f.length > before && f.find(l => /\bfocused\b/.test(l)) }
  if (!go) throw Error("没有出现前往文件夹输入框，请读取窗口核对。")
  const id = go.match(/\[(\d+)\]/)[1]
  if (!(await app.setValue(id, path)).dispatched) { await app.pressKey("a", ["command"]); await app.typeText(path) }
  await app.pressKey("return")
  let closed = false
  for (let i = 0; i < 6 && !closed; i++) { await pause(250); closed = fields(tree = await read()).length <= before }
  if (!closed) { await app.pressKey("escape"); return inspect("无法切换到该路径，请确认目录存在：" + path + "。已关闭前往框，面板保持原样。") }
  await app.pressKey("return")
  for (let i = 0; i < 20 && panel(tree); i++) { await pause(250); tree = await read() }
  if (panel(tree)) throw Error("文件面板还开着，未确认保存或打开，请读取窗口核对。")
  if (/\bAXSheet\b|subrole=AXDialog/.test(tree)) return inspect("面板已关闭，但出现了新的对话框，未处理：\n" + dfBrief(tree, [], 1500))
  const size = !guarded && !existed && (await fs.stat(path).catch(() => undefined))?.size
  return inspect(existed ? "已选定并打开 " + path : size ? "已保存到 " + path + "（" + size + " 字节）" : "已在面板里确认 " + path + "，面板已关闭。"), true
}
// Clipboard delivery of a file reference (default) or a PNG bitmap, temporary-write and owned-only
// restore semantics after Peekaboo ClipboardTemporaryWrite (MIT). The host writes, pastes with ⌘V and restores.
var dfPasteFile = async (app, path, as = "file") => {
  if (!(await app.paste("deepfall-clip:" + (as === "image" ? "image" : "file") + ":" + path)).dispatched)
    throw Error("图片或文件没有粘贴成功，请读取窗口核对。")
  return inspect("已把 " + path + " 粘贴到当前插入位置，请读取窗口核对落点。"), true
}
`

export type Front = { name: string, id: string, pid: number }

// Hints only. A name in the request never grants access or chooses a window.
// One running app the request names is read first, otherwise the front app;
// the caller has already removed blocked apps from the front candidates.
export function discover(text: string, names: ReadonlyMap<string, string>, front?: Front, order: Front[] = []) {
  const head = text.split(/[，,。；;\n]/u, 1)[0].slice(0, 120).toLowerCase()
  const aliases = [...names].filter(([name]) => name.length > 1 && head.includes(name.toLowerCase()))
  // Generic words from the request: quoted text, codes such as order numbers, short phrases.
  const words = [...new Set([...text.matchAll(/[“"「『‘]([^”"」』’]{1,40})[”"」』’]/gu)].map(m => m[1])
    .concat(text.match(/[A-Za-z0-9][\w.-]{2,}/g) ?? [], text.split(/[\s，,。；;：:、！!？?“”"「」『』‘’'（）()]+|的|和|与|把|将|并|再|然后/u)
      .filter(w => w && w.length >= 2 && w.length <= 6)))].slice(0, 8)
  return String.raw`
var dfFound = typeof dfDiscover === "function" ? await dfDiscover(${JSON.stringify(head)},${JSON.stringify(aliases)},${JSON.stringify(front ?? null)},${JSON.stringify(order)},${JSON.stringify(words)}) : undefined
var dfApp = dfFound?.app, dfWin = dfFound?.win, dfTree = undefined
`
}

type Plan = { label: string, right: boolean } | { cell: string, expression: string }

const endpoint = String.raw`
  const action = plan.right ? "AXIncrement" : "AXDecrement"
  function slider(tree) {
    const rows = tree.split("\n")
    const matches = rows.filter((line, i) => {
      if (!/^\s*- \[\d+\] AXSlider\b/.test(line)) return false
      const label = JSON.stringify(plan.label)
      const previous = rows[i-1] || ""
      return line.includes(" " + label) || line.includes(" description=" + label) ||
        (/^\s*- (?:\[\d+\] )?AXStaticText\b/.test(previous) && previous.includes(" " + label))
    })
    if (matches.length !== 1) return
    const row = matches[0], bounds = row.match(/ bounds=\[([^\]]+)\]$/)?.[1].split(",").map(Number)
    const value = row.match(/ = "(-?\d+(?:\.\d+)?)"/)
    if (value && bounds && bounds[2] > bounds[3] && !row.includes(" disabled") &&
        row.match(/ actions=\[([^\]]+)\]/)?.[1].includes(JSON.stringify(action)))
      return { id:row.match(/\[(\d+)\]/)[1], value:Number(value[1]) }
  }
  let current = slider(tree)
  if (current) {
    for (let i = 0; i < 32; i++) {
      await dispatch(dfWin.performAction(current.id, action))
      const next = slider(await read())
      if (!next || (plan.right ? next.value < current.value : next.value > current.value)) break
      if (next.value === current.value) {
        if (!i) throw Error("滑块读数未变化，未确认端点。")
        return inspect("已核对：" + plan.label + "滑块已向" + (plan.right ? "右" : "左") + "调至 " + next.value + "，继续调节读数不再变化。")
      }
      current = next
    }
    throw Error("未确认滑块端点。")
  }
`

const matchesCalculation = String.raw`
  const [a, b] = expression.split(/[+*/-]/).map(Number)
  const op = expression.match(/[+*/-]/)[0]
  const expected = op === "+" ? a+b : op === "-" ? a-b : op === "*" ? a*b : a/b
  const value = shown?.replace(/−/g, "-").replace(/[\s'’]/g, "")
  const verified = value && [value, value.replace(/[.,]/g, c => c === "." ? "," : ".")].some(s =>
      /^-?\d+(,\d{3})*(\.\d+)?([Ee][+-]?\d+)?$/.test(s) &&
      Math.abs(Number(s.replace(/,/g, "")) - expected) <= (Number.isInteger(expected) ? 0 : Math.abs(expected) * 1e-9))
`

const formula = String.raw`
  const { cell, expression } = plan
  const target = tree => tree.split("\n").filter(row => /^\s*- \[\d+\] AXTextField\b/.test(row) && row.includes(' "' + cell + '" '))
  const focus = tree => {
    if (!/^\s*- (?:\[\d+\] )?AXTable focused\b/m.test(tree)) return
    const fields = tree.split("\n").filter(row => /^\s*- \[\d+\] AXTextField focused\b/.test(row))
    return fields.length === 1 && fields[0].match(/ "([A-Z]{1,3}[1-9]\d*)" /)?.[1]
  }
  const empty = tree => target(tree).length === 1 && target(tree)[0].includes(' "' + cell + '" value=""') &&
      target(tree)[0].includes(" valueWritable=true")
  const from = focus(tree)
  if (from && empty(tree)) {
    const col = addr => [...addr.match(/^[A-Z]+/)[0]].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)
    const row = addr => Number(addr.match(/\d+$/)[0])
    const dx = col(cell)-col(from), dy = row(cell)-row(from)
    if (Math.abs(dx)+Math.abs(dy) <= 16) {
      for (const [n,key] of [[dx, dx>0?"Right":"Left"], [dy, dy>0?"Down":"Up"]])
        for (let i=0;i<Math.abs(n);i++) await dispatch(dfApp.pressKey(key))
      const at = await read()
      if (focus(at) !== cell || !empty(at)) throw Error("单元格选区或内容变化。")
      await dispatch(dfApp.typeText("=" + expression))
      await dispatch(dfApp.pressKey("Return"))
      const result = target(await read())
      const shown = result.length === 1 ? result[0].match(/ = "([^"]+)"/)?.[1] : undefined
      ${matchesCalculation}
      if (!verified) throw Error("计算结果未确认。")
      return inspect("已核对：" + cell + " 已输入 =" + expression + "，结果为 " + shown + "，未保存。")
    }
  }
`

// DSH retains top-level variables between calls. Invalidate the previous
// observation even if lookup fails, and never launch or focus an app here.
export function observe(name: string, id?: string, plan?: Plan) {
  return String.raw`
var dfApp = undefined, dfWin = undefined, dfTree = undefined
await (async ({ name, id, plan }) => {
  const caps = await cua.getCapabilities()
  inspect(caps)
  if (caps.sessionLocked !== false || !caps.permissions.accessibility) return
  const matches = (await cua.listApps()).filter(a => a.isRunning &&
    (a.id === id || [a.id, a.displayName].some(s => s.toLowerCase() === name.toLowerCase())))
  if (matches.length !== 1 || !matches[0].pid) return inspect("未匹配唯一运行中的应用，未读取窗口。")
  const match = matches[0]
  if (/deepfall/i.test(match.displayName + " " + match.id)) return
  dfApp = await cua.getApp(String(match.pid))
  const app = dfApp
  ${windowTargets}
  if (targets.length !== 1) return inspect({ dfApp: match.displayName, windows: windows.slice(0, 12).map(w => [w.windowId, w.title.slice(0, 100), w.bounds]) })
  dfWin = await dfApp.getWindow(targets[0].windowId)
  const read = () => dfWin.getAccessibilityTree({details:true})
  const tree = await read()
  ${plan ? String.raw`
  if (!/^(Accessibility tree truncated|Window discovery incomplete|\s*\[(Child list incomplete|One child could not be read))/m.test(tree)) {
    const dispatch = async result => { if (!(await result).dispatched) throw Error("操作未派发。") }
    ${'label' in plan ? endpoint : formula}
  }
  ` : ''}
  inspect({ dfApp: match.displayName, dfWin: targets[0].windowId })
  dfTree = tree.split("\n")
    .filter(line => !/AXSecureTextField|AXTextArea|密码|口令|验证码|密钥|password|passcode|secret|token/i.test(line))
    .join("\n")
  const rows = dfTree.split("\n").map(line => line.trim().slice(0, 220))
  const compact = rows.join("\n")
  if (compact.length <= 4400) return inspect(compact)
  const key = rows.filter(line => /\b(?:focused|selected(?![=])|AXComboBox|AXSearchField|AXSlider|AXRadioButton|AXTabGroup)\b/i.test(line)).join("\n")
  inspect([compact.slice(0, 1200), "… 关键控件", key.slice(0, 1100), key.length > 1100 ? key.slice(-900) : "", "… 末尾", compact.slice(-1100)].join("\n"))
})(${JSON.stringify({name, id, plan})})
`
}

export function openApp(query: string) {
  return String.raw`
await (async query => {
  const exact = row => [row.id, row.displayName].some(s => s?.toLowerCase() === query.toLowerCase())
  const running = (await cua.listApps()).filter(exact)
  const apps = running.length ? running : (await cua.findApps(query)).filter(exact)
  if (apps.length !== 1) throw Error("未找到唯一匹配的应用。请核对名称或应用标识。")
  const app = await cua.getApp(apps[0].identity || apps[0].id)
  const visible = async () => (await app.getWindows()).some(w => w.isOnScreen)
  if (!await visible()) await app.show()
  await app.activate()
  if (!await visible()) throw Error("未确认应用窗口已出现。请重新查看。")
  inspect({ opened: true, app: apps[0].displayName })
})(${JSON.stringify(query)})
`
}

// Preserve the calculator shortcut's per-key observation and displayed-result
// check. The only argument is the validated two-operand expression.
export function calculate(expression: string) {
  return String.raw`
await (async expression => {
  const app = await cua.getApp("com.apple.calculator")
  const visible = async () => (await app.getWindows()).filter(w => w.isOnScreen)
  if (!(await visible()).length) await app.show()
  await app.activate()
  const caps = await cua.getCapabilities()
  ${windowTargets}
  if (targets.length !== 1) throw Error("请确认唯一的计算器窗口。")
  const win = await app.getWindow(targets[0].windowId)
  const read = () => win.getAccessibilityTree({ details: true })
  const display = tree => tree.match(/^\s*- (?:\[\d+\] )?AXScrollArea\b[^\n]*? id="StandardInputView;value:([^"]+)"/m)?.[1]
  const digits = ["Zero","One","Two","Three","Four","Five","Six","Seven","Eight","Nine"]
  const ops = { "+": "Add", "-": "Subtract", "*": "Multiply", "/": "Divide" }
  const keys = ["Clear", ...[...expression].map(c => digits[c] || ops[c]), "Equals"]
  let tree = await read()
  for (const [index, key] of keys.entries()) {
    if (!tree.includes(' id="Mode: basic; unitConversion: false"')) throw Error("请先确认计算器为标准模式并关闭单位换算。")
    if (/^(Accessibility tree truncated|Window discovery incomplete|\s*\[(Child list incomplete|One child could not be read))/m.test(tree)) throw Error("控件树不完整，无法确认名称唯一。")
    const buttons = tree.split("\n").filter(line => /^\s*- \[\d+\] AXButton\b/.test(line) &&
      / actions=\[[^\]]*"AX(?:Press|Pick)"/.test(line) &&
      (line.includes(' id="' + key + '"') || (key === "Clear" && line.includes(' id="AllClear"'))))
    if (buttons.length !== 1) throw Error("第 " + (index + 1) + " 步未找到唯一匹配的控件，已停止，请勿重发。")
    if (!(await win.invoke(buttons[0].match(/\[(\d+)\]/)[1])).dispatched) throw Error("控件操作未派发，请重新查看。")
    tree = await read()
    if (!index && display(tree) !== "0") throw Error("无法确认计算器已清零，已停止。")
  }
  const shown = display(tree)
  ${matchesCalculation}
  if (!verified) {
    throw Error("计算器当前读数与操作不符，请核对窗口，勿重复按键。")
  }
  inspect("计算器显示 " + shown)
})(${JSON.stringify(expression)})
`
}
