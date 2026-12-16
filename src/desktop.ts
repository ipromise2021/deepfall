import { executable } from './panel.ts'

// Local decisions use DSH's own tool. No additional desktop tool
// or window/element abstraction is exposed to the planner.
export const program = 'cua_run_code'

// Hints only. A name in the request never grants access or chooses a window.
export function discover(text: string, names: ReadonlyMap<string, string>) {
  const head = text.split(/[，,。；;\n]/u, 1)[0].slice(0, 120).toLowerCase()
  const aliases = [...names].filter(([name]) => name.length > 1 && head.includes(name.toLowerCase()))
  return String.raw`
var dfApp = undefined, dfWin = undefined, dfTree = undefined, dfMark = ${JSON.stringify(executable)}
await (async (head, aliases) => {
  const caps = await cua.getCapabilities()
  inspect(caps)
  if (caps.sessionLocked !== false || !caps.permissions.accessibility) return
  // Name matching is only a hint; list every running app as well, so a
  // differently named target never costs Flash another listApps round.
  const apps = (await cua.listApps()).filter(a => a.isRunning)
  inspect({candidates:apps.filter(a => aliases.some(([,id])=>id===a.id) ||
    a.displayName.length > 1 && head.includes(a.displayName.toLowerCase())).map(({id,pid,displayName})=>({id,pid,displayName})),
    running:apps.map(({id,pid,displayName})=>displayName + " | " + id + (pid ? " | " + pid : ""))})
})(${JSON.stringify(head)},${JSON.stringify(aliases)})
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

const windowTargets = String.raw`
  const windows = (await app.getWindows()).filter(w => w.isOnScreen && w.onCurrentSpace !== false)
  // Window lists also contain status items. Match the one AX window by
  // global bounds, without reading the contents of competing documents.
  let targets = windows
  if (windows.length > 1 && caps.appLevelAccessibility) {
    const roots = await app.getAccessibilityTree({details:true, maxDepth:1})
    const frames = roots.split("\n").filter(row => /^\s*- (?:\[\d+\] )?AX(?:Window|Sheet)\b/.test(row))
    const frame = frames.length === 1 && frames[0].match(/ bounds=\[([^\]]+)\]$/)?.[1].split(",").map(Number)
    if (frame) targets = windows.filter(({bounds:b}) => [b.x,b.y,b.width,b.height].every((n,i) => n === frame[i]))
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
