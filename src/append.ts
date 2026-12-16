import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import type { Instant } from './instant.ts'

export const documentNames = ['deepfall_append_lines', 'deepfall_replace_text'] as const

// Only data crosses into the fixed program. The normal CUA entry supplies
// the sandbox, approval path, ordered child dispatch, cancellation and logs.
export function documentTool(name: typeof documentNames[number], program: ToolDefinition, userText: () => string | undefined, current?: () => Instant | undefined): ToolDefinition {
  const replacing = name === 'deepfall_replace_text'
  return {
    name,
    description: replacing
      ? '首选。在 Mac 文本编辑中指定文稿原位替换唯一一处文字，核对原文、选区和结果。仅传标题、原文、替换文字和保存标志。'
      : '首选。向 Mac 文本编辑中指定文稿逐行追加并回读。独立原文行必须用 lastLines 直接引用本条用户消息，保留全部行首和编号。lastLines 和 lines 二选一。',
    parameters: {
      type: 'object', additionalProperties: false, required: replacing ? ['title', 'oldText', 'newText', 'save'] : ['title', 'save'],
      properties: {
        title: { type: 'string', description: '文稿窗口的准确标题，含扩展名，不含路径。' },
        ...(replacing ? {
          oldText: { type: 'string', description: '要原位替换的唯一一段原文，逐字匹配。' },
          newText: { type: 'string', description: '替换后的文字，不为空。' },
        } : {
          lastLines: { type: 'integer', minimum: 1, description: '优先使用。用户消息末尾要逐字追加的完整行数。末尾三行传 3，省略 lines。' },
          skipLast: { type: 'integer', minimum: 0, description: '仅当原文后另有说明行时，先略过末尾这些行，再按 lastLines 取原文。' },
          lines: { type: 'array', items: { type: 'string' }, description: '仅用户要求改写、生成、调整顺序、去编号或提取同句文字时使用，每项一行。' },
        }),
        save: { type: 'boolean', description: '用户要求保存时为 true。' },
      },
    },
    output: program.output,
    projectContent: program.projectContent,
    presentCall: () => ({ card: 'generic', title: '编辑并核对文稿', kind: 'execute' }),
    async execute(args, exec) {
      const { title, lines: supplied, lastLines, skipLast = 0, oldText, newText, save } = args as Record<string, unknown>
      if (!replacing && (oldText !== undefined || newText !== undefined)) throw Error('追加不能同时替换。尚未写入。')
      const plain = (s: unknown) => typeof s === 'string' && !/[\u0000-\u001f\u007f]/u.test(s)
      if (typeof title !== 'string' || !title.trim() || typeof save !== 'boolean') throw Error('请指定文稿标题和是否保存。')
      let lines = supplied
      if (replacing) {
        if (supplied !== undefined || lastLines !== undefined || skipLast !== 0 ||
            !oldText || !newText || oldText === newText || !plain(oldText) || !plain(newText)) {
          throw Error('替换只接收一对不同的非空文字，不可同时追加。尚未写入。')
        }
      } else if (lastLines !== undefined) {
        const source = userText()?.replace(/\r?\n$/u, '').split(/\r\n?|\n/u)
        if (!source || supplied !== undefined || typeof lastLines !== 'number' || !Number.isInteger(lastLines) || lastLines < 1 ||
            typeof skipLast !== 'number' || !Number.isInteger(skipLast) || skipLast < 0 || lastLines + skipLast > source.length) {
          throw Error('只能引用本次用户纯文字消息中的有效行数，不能同时传 lines。尚未写入。')
        }
        const end = source.length - skipLast
        lines = source.slice(end - lastLines, end)
      } else if (skipLast !== 0) throw Error('skipLast 仅与 lastLines 一起使用。')
      if (!replacing && (!Array.isArray(lines) || !lines.length || !lines.every(plain))) {
        throw Error('请指定要追加的普通文字行。')
      }
      const { atEnd, pending } = current?.() ?? {}
      const code = String.raw`
await (async ({ title, lines, oldText, newText, save, atEnd, pending }) => {
  const app = await cua.getApp("com.apple.TextEdit")
  const matches = (await app.getWindows()).filter(w => w.title === title && w.isOnScreen)
  if (matches.length !== 1) throw Error("未找到唯一可见的同名文稿，尚未写入。")
  const win = await app.getWindow(matches[0].windowId)
  const read = async () => {
    const tree = await win.getAccessibilityTree({ details: true })
    const row = tree.split("\n").find(s => /^\s*- \[\d+\] AXTextArea focused valueWritable=true selectionWritable=true /.test(s))
    const value = row?.match(/(?: = | value=)("(?:\\.|[^"\\])*")/)
    const selection = value && row.slice(value.index + value[0].length).match(/ selection=\[(\d+),(\d+)\]/)
    if (!selection || !tree.includes('AXWindow subrole=AXStandardWindow ' + JSON.stringify(title))) {
      throw Error("无法确认文稿标题和编辑区焦点。停止操作，先核对已写内容。")
    }
    return { text: JSON.parse(value[1]), id: row.match(/\[(\d+)\]/)[1], start: Number(selection[1]), length: Number(selection[2]) }
  }
  if (save) await app.activate()
  const before = await read()
  let expected = before.text
  let caret = expected.length
  const verify = async (length = 0) => {
    const current = await read()
    if (current.text !== expected || current.start !== caret || current.length !== length) throw Error("原文、输入结果或选区不符。已停止，请勿重发。")
  }
  if (oldText !== undefined) {
    caret = expected.indexOf(oldText)
    if (caret < 0 || caret !== expected.lastIndexOf(oldText)) throw Error("原文未出现或出现多处，尚未改动。请明确唯一的原文范围。")
    if ((atEnd && !/^(?:\r?\n)?$/.test(expected.slice(caret + oldText.length))) || pending?.some(line => expected.includes(line))) {
      throw Error("文末内容与上一步不符，已停止，未替换。请勿重复操作。")
    }
    await win.selectText(before.id, oldText)
    await verify(oldText.length)
    await app.typeText(newText)
    expected = expected.slice(0, caret) + newText + expected.slice(caret + oldText.length)
    caret += newText.length
    await verify()
  } else {
    if (before.start !== caret || before.length !== 0) {
      await app.pressKey("Down", ["command"])
      await verify()
    }
    let separator = expected && !expected.endsWith("\n") ? "\n" : ""
    for (const line of lines) {
      const addition = separator + (line || "\n")
      separator = line ? "\n" : ""
      await app.typeText(addition)
      expected += addition
      caret = expected.length
      await verify()
    }
  }
  if (save) {
    await app.pressKey("s", ["command"])
    await verify()
  }
  inspect({ title, ...(lines ? { appended: lines } : { oldText, newText }), otherContentPreserved: true, saveRequested: save })
})(${JSON.stringify({title, lines, oldText, newText, save, atEnd, pending})})
`
      return program.execute({ code, description: '编辑并核对文稿' }, exec)
    },
  }
}
