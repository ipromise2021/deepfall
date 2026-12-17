// Measurement only, and only with the experiment log on: could each coordinate
// click have been addressed by role and name instead? A click counts as
// provable when the window was read whole after the last dispatched input, so
// that tree is the screen the click landed on. It logs counters and a verdict:
// no tree text, control name or coordinate leaves this module, and no task
// behaviour depends on it.
import { expLog } from './exp-log.ts'

type Box = readonly [number, number, number, number]
type Rect = { x: number, y: number, width: number, height: number }
export type Node = { role: string, name: string, editable: boolean, indexed: boolean, parent: number, depth: number, path: string, box?: Box }
type Read = { at: number, truncated: boolean, rect?: Rect, nodes?: Node[] }
type Verdict = 'resolvedUnique' | 'noMatch' | 'ambiguous' | 'noGeometry' | 'unprovableAfterInput' | 'truncated' | 'noRead'

const STR = '"((?:[^"\\\\]|\\\\.)*)"'
const TITLE = new RegExp(`^(?: [\\w.]+=(?:${STR}|\\[[^\\]]*\\]|\\S+)|\\s\\w+(?=\\s|$))* ${STR}`)
const DESCRIPTION = new RegExp(` description=${STR}`), PLACEHOLDER = new RegExp(` placeholder=${STR}`), VALUE = new RegExp(` = ${STR}`)

// DSH's text tree. Name: title (or the description DSH prints in its place),
// description, an editable field's placeholder, a static text's value; never
// a field's value, which is the user's content. Positions come from the
// read's `elements` when the host passes them on, else from a `details` tree.
export function parseTree(tree: string, elements?: readonly { elementId?: unknown, bounds?: unknown }[]): Node[] {
  const boxes = new Map<string, Box>()
  for (const e of elements ?? []) if (Array.isArray(e.bounds) && e.bounds.length === 4) boxes.set(String(e.elementId), e.bounds as unknown as Box)
  const nodes: Node[] = [], stack: number[] = []
  for (const line of tree.split('\n')) {
    const m = line.match(/^(\s*)- (?:\[(\d+)\] )?(AX\w+)(.*)$/)
    if (!m) continue
    const depth = m[1].length >> 1, id = m[2], role = m[3], rest = m[4]
    const pick = (re: RegExp) => (rest.match(re)?.at(-1) ?? '').replace(/\\(.)/g, '$1')
    const editable = / valueWritable=true/.test(rest) && role !== 'AXRadioButton' && role !== 'AXCheckBox'
    const inline = rest.match(/ bounds=\[([-\d.,]+)\]/)?.[1].split(',').map(Number)
    while (stack.length && nodes[stack.at(-1)!].depth >= depth) stack.pop()
    const parent = stack.at(-1) ?? -1
    nodes.push({ role, editable, indexed: id !== undefined, parent, depth, path: (parent < 0 ? '' : nodes[parent].path + '>') + role,
      name: pick(TITLE) || pick(DESCRIPTION) || (editable ? pick(PLACEHOLDER) : '') || (role === 'AXStaticText' ? pick(VALUE) : ''),
      box: id === undefined ? undefined : boxes.get(id) ?? (inline?.length === 4 ? inline as unknown as Box : undefined) })
    stack.push(nodes.length - 1)
  }
  return nodes
}

// The row a control sits in, named by its first static text.
function row(nodes: Node[], i: number) {
  let p = nodes[i].parent
  while (p >= 0 && nodes[p].role !== 'AXRow') p = nodes[p].parent
  for (let j = p + 1; p >= 0 && j < nodes.length && nodes[j].depth > nodes[p].depth; j++)
    if (nodes[j].role === 'AXStaticText' && nodes[j].name) return nodes[j].name
  return ''
}

// The smallest positioned control under a screen point. It must be a leaf (a
// point in the gap between a container's children names nothing), carry a
// name or be editable, and be the only one of its role and name: alone, then
// with its ancestor path, then with its row.
export function resolve(nodes: Node[], x: number, y: number): 'resolvedUnique' | 'noMatch' | 'ambiguous' | 'noGeometry' {
  let hit = -1, area = Infinity
  nodes.forEach((n, i) => {
    if (!n.box) return
    const [left, top, width, height] = n.box
    if (x >= left && x < left + width && y >= top && y < top + height && width * height <= area) { hit = i; area = width * height }
  })
  if (!nodes.some(n => n.box)) return 'noGeometry'
  const n = nodes[hit]
  if (!n || (!n.name && !n.editable)) return 'noMatch'
  for (let j = hit + 1; j < nodes.length && nodes[j].depth > n.depth; j++) if (nodes[j].box) return 'noMatch'
  let same = nodes.flatMap((o, i) => o.indexed && o.role === n.role && o.name === n.name ? [i] : [])
  if (same.length > 1) same = same.filter(i => nodes[i].path === n.path)
  if (same.length > 1) { const mine = row(nodes, hit); same = mine ? same.filter(i => row(nodes, i) === mine) : same }
  return same.length === 1 ? 'resolvedUnique' : 'ambiguous'
}

// Fed every nested CUA result in order: `value` is undefined for a failed call.
export function coordProbe() {
  const reads = new Map<string, Read>(), shots = new Map<string, Rect & { w: number, h: number }>()
  const count = { totalCoordClicks: 0, provable: 0, resolvedUnique: 0, unprovableAfterInput: 0, truncated: 0, noMatch: 0, ambiguous: 0, noGeometry: 0, noRead: 0 }
  let inputs = 0
  return (op: { method: string, params: Record<string, any> }, value: any, input: boolean) => {
    const { params } = op, key = `${params.appHandle}:${params.windowId ?? ''}`
    if (op.method === 'getState' && value) {
      // A diff is not a tree: it proves the moment but names nothing.
      reads.set(key, { at: inputs, truncated: value.truncated === true,
        rect: Array.isArray(value.windows) ? value.windows.find((w: any) => w?.windowId === params.windowId)?.bounds : undefined,
        nodes: params.showDiff === true || typeof value.tree !== 'string' ? undefined : parseTree(value.tree, value.elements) })
    } else if (op.method === 'screenshot' && value?.bounds) {
      shots.set(key, { ...value.bounds, w: value.pixelWidth, h: value.pixelHeight })
    } else if (op.method === 'click' && value && typeof params.x === 'number') {
      const read = reads.get(key)
      let verdict: Verdict = !read ? 'noRead' : read.at !== inputs ? 'unprovableAfterInput' : read.truncated ? 'truncated' : 'noGeometry'
      if (read && verdict === 'noGeometry') {
        count.provable++
        // DSH's own mapping (dsh-cua coordinates.ts), plus the window's screen origin.
        const frame = params.relative === true ? read.rect && { ...read.rect, w: 1000, h: 1000 } : shots.get(key)
        if (read.nodes && frame?.w && frame.h)
          verdict = resolve(read.nodes, frame.x + params.x * frame.width / frame.w, frame.y + params.y * frame.height / frame.h)
      }
      count.totalCoordClicks++
      count[verdict]++
      expLog('coord-probe', { verdict, ...count })
    }
    if (input) inputs++
    return count
  }
}
