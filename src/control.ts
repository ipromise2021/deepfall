import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { createHash, randomUUID } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { StreamChunk, ToolCallId } from '@deepseek-ai/dsh-llm/types'
import type {} from '@deepseek-ai/dsh-cua'
import type { CuaOperation } from '@deepseek-ai/dsh-cua/api'
import { createUserMessage } from '@deepseek-ai/dsh-llm/message'
import type { ToolDefinition, ToolExecutionToken, ToolRunContext, ToolStep } from '@deepseek-ai/dsh-tools'
import { documentNames, documentTool } from './append.ts'
import { discover, program } from './desktop.ts'
import { instant, type Instant } from './instant.ts'
import { refusal, type Blocklist } from './blocklist.ts'
import { expLog } from './exp-log.ts'

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap { 'deepfall-notice': { kind: 'deepfall-notice', form: 'notice', summary: string } }
}

type Phase = 'off' | 'ready' | 'active' | 'stopping' | 'paused' | 'blocked'
type Status = { phase: Phase, detail: string }
type Step = {
  tools: ToolStep
  signal: AbortSignal
  parents: Map<ToolExecutionToken, string>
  local?: Instant
  waitMs?: number
  localId?: string
  attempted?: boolean
  started?: number
  generating?: boolean
  retried?: boolean
  single?: string
}
// One root cua_run_code call: its last dispatched input and whether the
// program itself read the same target afterwards.
type Run = { last?: { appHandle: string, windowId?: string }, readAfter?: boolean, extra?: string }
type Control = {
  agent: Agent
  unmask: () => void
  view: Status
  revision: number
  cleanup?: Promise<void>
  step?: Step
  progress?: {
    seen: Set<string>, repeats: number, warned?: boolean
    input?: { appHandle: string, windowId?: string, digest: string }
  }
  userText?: string
  recent?: { title: string; text: string; at: number; pending?: string[] }
  pending?: { call: Instant; delay: number }
  outcome?: string
  reply?: string
  failure?: string
  deadline?: string
  redirectId?: string
  focus: Map<string, { windowId?: string, focusedWindowId?: string }>
  selectors: Map<string, string>
}

const isProgram = (name: string) => name === program || documentNames.some(tool => name === tool)
const keyboard = new Set<CuaOperation['method']>(['pressKey', 'sendKeyEvent', 'typeText', 'paste'])
// DSH also injects non-waking notices (e.g. a changed approval setting).
// They are not a user instruction and have no "remove from queue" button.
const queued = (agent: Agent) => agent.inbox.nextTurn.length > 0 ||
  agent.inbox.nextStep.some(message => message.source.kind === 'user')
const pending = '原会话有待办，请先从队列移出旧指令，再恢复或关闭。'
const flash = (model?: { provider: string, model: string }) =>
  model?.model === 'deepseek-flash' && ['deepseek-account', 'deepseek-official'].includes(model.provider)
const digest = (...parts: unknown[]) => createHash('sha256').update(JSON.stringify(parts)).digest('hex')

// DSH's own non-UI tools stay available with their native sandbox and
// approval. Agents, teams, schedules, workflows, goals, todos, plan mode and
// session control stay hidden: they only give a no-thinking Flash more ways
// to pick the wrong tool. Office tools appear after the office skill loads.
const open = new Set(['read', 'write', 'edit', 'apply_patch', 'glob', 'grep', 'bash', 'web_search', 'web_fetch',
  'skill', 'load_workspace_dependencies', 'document_render', 'document_convert', 'document_recalculate'])
const mutating = new Set(['write', 'edit', 'apply_patch', 'bash'])
// dsh-cua-macos AXTreeDifference: an unchanged diff read is exactly this
// sentence (plus an optional focus summary); any insert, update, move or
// "Removed element IDs" line comes under a different header instead.
const unchanged = (diff: string) => diff.startsWith('There has been no change in the accessibility tree')
const refreshLimit = 6000
function refresh(selector: string, appHandle: string, windowId?: string) {
  return String.raw`
await (async ({ selector, appHandle, windowId, limit }) => {
  const app = await cua.getApp(selector)
  if (app.appHandle !== appHandle) return
  const target = windowId ? await app.getWindow(windowId) : app
  const tree = await target.getAccessibilityTree({ showDiff: true })
  inspect(tree.length > limit ? tree.slice(0, limit) + "\n…（已截断，需要时请重读）" : tree)
})(${JSON.stringify({ selector, appHandle, windowId, limit: refreshLimit })})
`
}

// DSH owns snapshot validation. This classification is for panel feedback.
function isInput(op: CuaOperation) {
  switch (op.method) {
    case 'getCapabilities': case 'listApps': case 'findApps': case 'getApp':
    case 'launchApp': case 'activate': case 'show': case 'listWindows':
    case 'getState': case 'screenshot': case 'listActions': case 'getActionSchema':
      return false
    default: return true
  }
}

export function installControl(ctx: Context, names: () => ReadonlyMap<string, string>, blocklist: Blocklist, notify: (agent: Agent, status: Status, reply?: string) => void) {
  let current: Control | undefined

  function status(agent: Agent): Status {
    if (current?.agent === agent) return { ...current.view }
    return { phase: 'off', detail: current ? '另一个会话正在使用电脑操作。' : '尚未开启' }
  }

  function show(s: Control, phase: Phase, detail: string) {
    if (s !== current) return
    s.view = { phase, detail }
    notify(s.agent, s.view, phase === 'ready' ? s.failure ?? s.reply ?? s.outcome : undefined)
  }

  function forget(s: Control) {
    if (s !== current) return
    current = undefined
    s.unmask()
    notify(s.agent, status(s.agent))
  }

  // Invalidate the step synchronously, including calls still awaiting approval.
  // Never wait on the driver inside its own event or tool callback.
  function halt(s: Control): Promise<void> {
    if (s.cleanup) return s.cleanup
    const interrupted = Boolean(s.step?.parents.size)
    delete s.step
    delete s.pending
    s.focus.clear()
    delete s.userText
    delete s.reply
    delete s.outcome
    delete s.failure
    show(s, 'stopping', '正在停止，等待任务退出并松开键鼠…')
    const agent = s.agent
    const programs = ctx.get('cuaPrograms')
    const drain = async () => {
      agent.cancel({ kind: 'user' }, { keepInbox: true })
      if (!programs) throw new Error('电脑操作服务不可用')
      // Release just the interrupted CUA worker. A non-cooperative JS timer
      // would otherwise keep the entire stop waiting for the PTC grace period.
      if (interrupted) await programs.release(agent)
      await agent.whenIdle()
      await programs.releaseInputs(agent)
      if (agent.status !== 'idle') throw new Error('仍有任务在运行')
    }
    let timer: ReturnType<typeof setTimeout>
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('等待停止超时')), 6000)
    })
    s.cleanup = Promise.race([drain(), deadline]).then(
      () => show(s, 'paused', queued(agent) ? pending : s.deadline ?? '已暂停，键鼠已释放。请核对窗口里的最后一步。'),
      () => show(s, 'blocked', '尚未确认停稳或松键。请检查当前窗口，再按一次停止。'),
    ).finally(() => {
      clearTimeout(timer)
      delete s.cleanup
    })
    return s.cleanup
  }

  function checkReady(agent: Agent) {
    if (agent.status !== 'idle') throw new Error('请先停止当前任务。')
    if (queued(agent)) throw new Error(pending)
    if (!flash(agent.model.current())) throw new Error('请在本会话选择官方 DeepSeek Flash。')
    if (!ctx.get('cuaPrograms') || !ctx.tools.get(program, agent)) {
      throw new Error('请开启自动电脑操作，并使用标准模式的会话。')
    }
  }

  // Finish only a verified, standalone action. A planned wait, a query or a
  // batch still needs the rest of its turn. DSH checks final tool success.
  function controlled(tool: ToolDefinition): ToolDefinition {
    return {
      ...tool,
      parameters: {
        ...tool.parameters,
        properties: { ...tool.parameters.properties as Record<string, unknown>, finalAction: { type: 'boolean',
          description: '仅用户要求的最后一个独立操作、无需回答或继续执行时为 true。查询、等待或多步中途不要传。' } },
      },
      async execute(args, exec) {
        const { finalAction, ...input } = args as Record<string, unknown>
        const value = await tool.execute(input, exec)
        const step = current?.step
        if (step && step.tools === exec.toolStep && !exec.signal.aborted &&
            (step.localId === exec.callId ? !step.local?.after :
              finalAction === true && step.single === exec.callId)) exec.concludeTurn()
        return value
      },
    }
  }

  async function command(agent: Agent, action: string, text?: string): Promise<Status> {
    if (action === 'start') {
      if (current) throw new Error('请先关闭已开启的电脑控制。')
      checkReady(agent)
      // restrict() rejects run_code and any allow name not yet inherited
      // (office tools load later), so hide the rest by name instead.
      const deny = ctx.tools.getAll(agent).map(t => t.name)
        .filter(name => ![program, 'cua', 'run_code', ...open, ...documentNames].includes(name))
      const native = ctx.tools.get(program, agent)!
      const disposers: (() => void)[] = []
      const unmask = () => { for (const dispose of disposers) dispose() }
      try {
        const userText = () => current?.agent === agent ? current.userText : undefined
        const planned = () => current?.agent === agent ? current.step?.local : undefined
        for (const name of documentNames) disposers.push(agent.ctx.tools.register(controlled(documentTool(name, native, userText, planned))))
        if (deny.length) disposers.push(agent.ctx.tools.restrict({ deny }))
      } catch (error) { unmask(); throw error }
      current = { agent, unmask, revision: 0, focus: new Map(), selectors: new Map(), view: { phase: 'ready', detail: '输入指令，按回车开始。' } }
      notify(agent, current.view)
      return status(agent)
    }
    const s = current
    if (!s || s.agent !== agent) throw new Error('当前会话未开启电脑控制。')
    if (action === 'submit' && s.view.phase === 'ready') {
      if (!text?.trim()) throw Error('请输入操作要求。')
      checkReady(agent)
      agent.followup(createUserMessage({source: {kind: 'user'}, content: [{ type: 'text', text }]}))
      return status(agent)
    }
    if (action === 'submit') action = 'redirect'
    if (action === 'resume') {
      if (s.view.phase !== 'paused') throw new Error('尚未确认停稳，请先停止。')
      checkReady(agent)
      s.revision++
      delete s.deadline
      show(s, 'ready', '已恢复。请发送新指令，操作前会重新查看窗口。')
      return status(agent)
    }
    if (!['pause', 'stop', 'takeover', 'redirect', 'disable'].includes(action)) {
      throw new Error('无法识别的电脑操作指令。')
    }
    const request = text ?? ''
    if (action === 'redirect' && (!request.trim() || s.view.phase === 'blocked')) {
      throw new Error('请先确认已停稳，再输入新的要求。')
    }
    const revision = ++s.revision
    if (s.view.phase !== 'paused') await halt(s)
    if (current !== s || s.revision !== revision || s.view.phase !== 'paused') return status(agent)
    if (action === 'disable') {
      if (queued(agent)) throw new Error(pending)
      forget(s)
    } else if (action === 'redirect') {
      checkReady(agent)
      const message = createUserMessage({
        source: { kind: 'user' },
        content: [
          { type: 'text', text: '取消上一条任务。先重读目标窗口，若先前操作已有意外结果，停下报告。新要求为\n' },
          { type: 'text', text: request },
        ],
      })
      s.redirectId = message.id
      show(s, 'ready', '已停稳，准备重新查看目标。')
      agent.followup(message)
    }
    return status(agent)
  }

  // The prompt assembly and all tools in its step share the exact same ToolStep.
  // A later approval must never adopt whatever step happens to be current then.
  ctx.on('system-prompt/assemble', (_assembly, { agent, toolStep, signal }, next) => {
    const s = current
    if (s && s.agent === agent && toolStep && signal) {
      if (s.view.phase === 'active' || s.view.phase === 'ready') {
        s.step = { tools: toolStep, signal, parents: new Map() }
      } else {
        // Cancelling before step admission returns the unconsumed claim to
        // the inbox. Simply rejecting the step would consume the message.
        agent.cancel({ kind: 'user' }, { keepInbox: true })
      }
    }
    return next()
  }, { prepend: true })

  ctx.on('agent/pre-step', async ({ agent, signal, messages, turn, step, modelSelection }, next) => {
    const s = current
    if (!s || s.agent !== agent) return next()
    const fresh = messages.findLast(message => message.source.kind === 'user')
    if (s.step?.signal !== signal || signal.aborted || !flash(modelSelection) || (step === 1 && !fresh)) {
      void halt(s)
      return Promise.resolve({ kind: 'reject' as const })
    }
    if (fresh) {
      s.progress = { seen: new Set(), repeats: 0 }
      s.focus.clear()
      delete s.pending
      delete s.failure
      delete s.deadline
      delete s.outcome
      delete s.reply
      // DSH preserves message identity through the inbox. Never quote the
      // redirect wrapper, injected instructions, tools or earlier messages.
      const blocks = fresh.id === s.redirectId ? fresh.content.slice(1) : fresh.content
      s.userText = blocks.length === 1 && blocks[0]?.type === 'text' ? blocks[0].text : undefined
      const recent = s.recent && Date.now() - s.recent.at < 120000 ? s.recent : undefined
      if (s.userText && messages.filter(m => m.source.kind === 'user').length === 1) {
        const apps = names()
        s.step.local = instant(s.userText, name => apps.get(name), recent)
        const text = s.userText.trim()
        if (step === 1 && (!s.step.local || s.step.local.observeOnly) &&
            (text.length >= 38 || (text.length >= 20 && /[，,、；;。\n]/u.test(text)))) {
          s.step.local ??= { name: program, observeOnly: true, args: { code: discover(text, apps), description: '查找指令提及的运行中应用' } }
        }
      }
      delete s.recent
      if (fresh.id === s.redirectId) delete s.redirectId
    } else if (s.pending) {
      s.step.local = s.pending.call
      s.step.waitMs = s.pending.delay
      delete s.pending
    }
    show(s, 'active', !s.step.local ? 'Flash 正在处理当前指令。' : s.step.local.summary ? '本机正在处理明确指令。' : '正在读取目标窗口。')
    const decision = await next()
    const progress = s.progress
    if (decision.kind !== 'reject' && progress && progress.repeats >= 2 && !progress.warned &&
        s.step?.signal === signal && !signal.aborted && !fresh && !s.step.local && !s.failure && !s.outcome && !s.reply) {
      progress.warned = true
      expLog('notice', { turn, repeats: progress.repeats })
      // Loop requests are frozen. Admit the reminder once, as a non-user
      // notice scoped to the ongoing task in the panel's in-memory log.
      const notice = createUserMessage({
        source: { kind: 'deepfall-notice', form: 'notice', summary: '本轮重复提醒' },
        content: [{ type: 'text', text: '连续两次同样的操作后界面没有变化。不要再试同一路径：换控件或路线，展开菜单栏（includeMenus: true）查找，能用文件、命令行或网页工具完成就改用它们，必须点坐标时用 relative: true。不要为达到终点跳过用户指定的操作。无法确认时停下报告。' }],
      })
      return { ...decision, messages: [...decision.messages, notice] }
    }
    return decision
  }, { prepend: true })

  // Use the native stream routing point. Only this turn's exact session and
  // abort signal may consume a local decision. The normal agent loop owns
  // history, application approval, each child dispatch, and cancellation.
  ctx.on('llm/stream', async function* (options, next): AsyncGenerator<StreamChunk> {
    const s = current, step = s?.step
    if (!s || !step || options.sessionId !== s.agent.session.id || options.signal !== step.signal ||
        options.purpose || !flash(options)) return yield* next()
    step.signal.throwIfAborted()
    // DSH owns the native program definition. Its verified local result
    // needs only a reply, without another network request for Flash.
    const terminal = s.failure ?? (!step.local ? s.outcome : undefined)
    if (terminal) {
      yield { type: 'text-delta', index: 0, text: terminal }
      yield { type: 'finish', reason: { kind: 'stop' } }
      return
    }
    const call = step.local
    if (call) {
      if (step.waitMs) {
        show(s, 'active', '上一段已核对，按要求等待。现在可以停止或改口。')
        await wait(step.waitMs, undefined, { signal: step.signal })
      }
      step.signal.throwIfAborted()
      if (s.step !== step || step.localId || !step.tools.declarations.some(t => t.name === call.name))
        throw Error('操作已过期，未重复执行。')
      const id = brandString<ToolCallId>('deepfall_' + randomUUID().replaceAll('-', ''))
      step.localId = id
      const args = JSON.stringify(call.args)
      yield { type: 'block-start', index: 0, blockType: 'tool-call' }
      yield { type: 'tool-call-delta', index: 0, id, name: call.name, argumentsDelta: args }
      yield { type: 'block-end', index: 0, block: { type: 'tool-call', id, name: call.name, arguments: args } }
      yield { type: 'finish', reason: { kind: 'tool-calls' } }
      return
    }
    // Unlike connection-idle time, reasoning tokens do not buy more time.
    // One budget per decision including native retries, never around a tool.
    // dsh-llm-retry retries failed requests only, so a stalled first decision
    // is resent here once: everything before the first tool-call or visible
    // text is held back, so dropping that attempt has no visible effect.
    step.started ??= Date.now()
    const budget = options.reasoningEffort === 'off' ? 18000 : options.reasoningEffort === 'low' ? 30000 : 60000
    const live = () => current === s && s.step === step && !step.signal.aborted
    const expire = () => {
      if (!live()) return
      s.deadline = (step.generating ? '未收到完整操作指令' : '等待下一步决定超时') + '，已暂停。请核对已执行的内容后改口。'
      void halt(s)
    }
    const remaining = () => Math.max(1, step.started! + budget + (step.generating ? 12000 : 0) - Date.now())
    const decisive = (c: StreamChunk) => c.type === 'tool-call-delta' || c.type === 'finish' ||
      (c.type === 'text-delta' && !!c.text.trim())
    let source = next()[Symbol.asyncIterator]()
    let retry: AbortController | undefined
    let held: StreamChunk[] = []
    let decided = false, late = false
    let pause: ReturnType<typeof setTimeout> | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    let reply = ''
    try {
      for (;;) {
        const pending = source.next()
        let r: IteratorResult<StreamChunk> | 'late'
        if (decided || late) r = await pending
        else {
          r = await Promise.race([pending, new Promise<'late'>(resolve => { pause = setTimeout(resolve, remaining(), 'late') })])
          clearTimeout(pause)
        }
        if (r === 'late') {
          if (!step.retried && live()) {
            step.retried = true
            expLog('first-token-retry', { waitedMs: Date.now() - step.started! })
            // The stalled stream cannot be aborted without the step signal;
            // close it after its next chunk and never forward its output.
            const stale = source
            void pending.then(() => stale.return?.(), () => undefined).catch(() => undefined)
            retry = new AbortController()
            source = ctx.llm.stream({ ...options, signal: AbortSignal.any([step.signal, retry.signal]) })[Symbol.asyncIterator]()
            held = []
            step.started = Date.now()
            continue
          }
          late = true
          expire()
          r = await pending
        }
        if (r.done) break
        let chunks = [r.value]
        if (!decided) {
          held.push(r.value)
          if (!decisive(r.value)) continue
          decided = true
          chunks = held
          held = []
        }
        for (const chunk of chunks) {
          if (chunk.type === 'tool-call-delta' && !step.generating) {
            step.generating = true
            clearTimeout(timer)
            timer = setTimeout(expire, remaining())
          }
          if (!step.generating && chunk.type === 'text-delta' && live()) {
            if (chunk.text.trim()) clearTimeout(timer)
            reply += chunk.text
            notify(s.agent, s.view, reply)
          }
          yield chunk
        }
      }
      for (const chunk of held) yield chunk
    } finally {
      clearTimeout(pause)
      clearTimeout(timer)
      retry?.abort()
    }
  })

  ctx.on('tools/pre-execute', (exec, next) => {
    const s = current
    if (s && s.agent === exec.agent && s.step && s.step.tools === exec.toolStep &&
        isProgram(exec.name) && !exec.parent) {
      s.step.parents.set(exec.token, exec.name)
    }
    return next()
  }, { prepend: true })

  // After a successful program dispatched input and never read that target
  // again, read the change in the same persistent sandbox, so the cua object
  // keeps the newest snapshot, and append it to this result. The model then
  // acts on current ids without spending a turn on a plain read.
  const runs = new Map<ToolExecutionToken, Run>()
  ctx.on('tools/execute', async (exec, next) => {
    const s = current
    if (!s || exec.agent !== s.agent || exec.name !== program || exec.parent || runs.has(exec.token)) return next()
    const run: Run = {}
    runs.set(exec.token, run)
    let result
    try { result = await next() }
    catch (error) { runs.delete(exec.token); throw error }
    const last = run.last
    const step = s.step
    const selector = last && s.selectors.get(last.appHandle)
    if (result.isError || !last || run.readAfter || !selector || exec.signal.aborted || current !== s || !step ||
        step.tools !== exec.toolStep || step.localId === exec.callId || s.failure || s.view.phase !== 'active' ||
        !exec.definition) return result
    const t0 = Date.now()
    try {
      await wait(150, undefined, { signal: exec.signal })
      run.readAfter = true
      const value = await exec.definition.execute({ code: refresh(selector, last.appHandle, last.windowId),
        description: '读取操作后的窗口变化' }, exec as ToolRunContext) as { logs?: unknown }
      const text = Array.isArray(value?.logs) ? value.logs.join('').trim() : ''
      if (text && !exec.signal.aborted) run.extra = '\n[操作后最新窗口变化]\n' + text
      expLog('refresh', { ms: Date.now() - t0, chars: text.length })
    } catch { expLog('refresh-skipped', { ms: Date.now() - t0 }) /* The action itself already succeeded. */ }
    return result
  })
  ctx.on('tools/post-execute', async (exec, result, next) => {
    const run = runs.get(exec.token)
    if (run && !exec.parent) runs.delete(exec.token)
    const decision = await next()
    if (!run?.extra || result.isError || decision.kind !== 'accept' || decision.value !== undefined) return decision
    return { ...decision, content: [...decision.content ?? result.content, { type: 'text', text: run.extra }] }
  })

  ctx.tools.guard(exec => {
    const s = current
    if (!s) return
    if (s.agent !== exec.agent) {
      if (isProgram(exec.name) || exec.name === 'cua') return '另一会话已占用电脑操作。'
      return
    }
    const step = s.step
    if (s.view.phase !== 'active' || !step || step.tools !== exec.toolStep ||
        step.signal.aborted || exec.signal.aborted || !flash(s.agent.model.current())) {
      return '任务已暂停、已更换或模型已切换。请勿重试旧操作。'
    }
    if (s.failure) return s.failure
    if (isProgram(exec.name) && !exec.parent && step.parents.has(exec.token)) return
    if (!exec.parent && open.has(exec.name)) {
      const args = exec.arguments as Record<string, unknown> | undefined
      if (exec.name === 'skill' && args?.name !== 'office') return '电脑操作技能已在提示中提供，本会话只可加载 office 技能。'
      // The block list also covers shell routes to an application.
      const hit = exec.name === 'bash' && typeof args?.command === 'string' ? blocklist.mentioned(args.command) : undefined
      if (hit) {
        s.failure = refusal(hit.name)
        return s.failure
      }
      if (mutating.has(exec.name)) step.attempted = true
      show(s, 'active', '正在用文件、命令行或网页工具处理。')
      return
    }
    if (exec.name !== 'cua' || !exec.parent || !step.parents.has(exec.parent.token)) {
      return '本会话仅允许电脑操作程序、文件、命令行、网页和办公文档工具。'
    }
    const op = exec.arguments as CuaOperation
    // The user's block list applies at once, to new and already granted handles.
    const refused = blocklist.check(op)
    if (refused) {
      s.failure = refused
      return refused
    }
    // Mac keys are sent to the focused window of the app. Keep DSH's
    // native control and snapshot checks, and reject a known focus conflict
    // even across program calls. Named document edits require positive proof.
    if (keyboard.has(op.method) && 'appHandle' in op.params) {
      const target = s.focus.get(op.params.appHandle)
      if (target?.windowId && target.focusedWindowId && target.windowId !== target.focusedWindowId)
        return '键盘焦点在另一个窗口，请重新核对目标。'
      if ((step.parents.get(exec.parent.token) !== program || (step.local && !step.local.summary)) &&
          (!target?.windowId || !target.focusedWindowId))
        return '无法确认目标窗口的键盘焦点，已停止写入。'
    }
    if (isInput(op)) {
      step.attempted = true
      show(s, 'active', '正在操作目标，请留意窗口变化。')
    }
  })

  ctx.on('tools/result', (exec, result) => {
    const s = current
    if (!s || exec.agent !== s.agent || !s.step || s.step.tools !== exec.toolStep) return
    if (isProgram(exec.name)) {
      s.step.parents.delete(exec.token)
      const local = s.step.local
      if (exec.name === program) {
        delete s.recent
        // A read-only observation still belongs to Flash. Once the local
        // program dispatched input, never let a failed check replay it.
        if (local && !local.summary && s.step.localId === exec.callId && s.step.attempted) {
          const receipt = !result.isError && result.content.flatMap(c => c.type === 'text' ? [c.text] : [])
            .join('\n').match(/已核对：([^\n'"]{1,120}。)/u)
          if (receipt) s.outcome = receipt[1]
          else s.failure ??= result.isError && result.error.message.includes('滑块读数未变化，未确认端点。')
            ? '滑块读数未变化，未确认端点。' : '已尝试操作，结果未确认，已停止。请检查目标窗口。'
          return
        }
        if (local?.summary && s.step.localId === exec.callId && !result.isError) {
          const text = result.content.find(c => c.type === 'text')?.text
          s.outcome = text?.match(/计算器显示[^\n'"]{1,80}/u)?.[0] ?? local.summary
        }
        return
      }
      if (result.isError) {
        // A partially written document must never be replayed.
        const note = result.error.message.split('\n')[0]?.replace(/^.*?Error: /, '').trim()
        s.failure ??= note && /^[\p{Script=Han}]/u.test(note) ? note.slice(0,180) : '文稿操作未确认，已停止。请先检查目标窗口。'
        delete s.pending
        delete s.recent
      } else {
        const a = exec.arguments as Record<string, unknown>
        const text = typeof a.newText === 'string' ? a.newText : Array.isArray(a.lines) && a.lines.length === 1 ? a.lines[0] : undefined
        delete s.recent
        if (typeof a.title === 'string' && typeof text === 'string' && text) {
          const pending = local?.after?.args.lines
          s.recent = { title: a.title, text, at: Date.now(), pending: Array.isArray(pending) ? pending : undefined }
        }
        if (local?.after && local.waitMs) s.pending = { call: local.after, delay: local.waitMs }
        if (local || result.concludesTurn) {
          s.outcome = (local ? '本机操作 · ' + local.summary : '已执行指定操作，请查看结果。')
        }
      }
      return
    }
    if (exec.name !== 'cua' || !exec.parent || !s.step.parents.has(exec.parent.token)) return
    const op = exec.arguments as CuaOperation
    const code = result.isError ? result.error.info?.code : undefined
    if (code === 'APP_ACCESS_TIMED_OUT') s.failure = '等待应用访问授权超时，本轮已停止。'
    if (code === 'SYSTEM_INPUT_APPROVAL_TIMED_OUT') s.failure = '等待系统键鼠操作授权超时，本轮已停止。'
    if (code === 'APP_ACCESS_DENIED' || code === 'APP_ACCESS_REVOKED' || code === 'SYSTEM_INPUT_DENIED' || code === 'SYSTEM_INPUT_APPROVAL_CANCELLED')
      s.failure = '未获授权，已停止。'
    if (code === 'SESSION_LOCKED' || (op.method === 'getCapabilities' && !result.isError && result.value &&
        typeof result.value === 'object' && 'sessionLocked' in result.value && result.value.sessionLocked === true))
      s.failure = '屏幕已锁定，已停止。请解锁后重新指定操作。'
    if (result.isError || s.failure) {
      show(s, 'active', s.failure ?? '本次操作未确认，请先核对窗口。')
      return
    }
    blocklist.record(op, result.value)
    const run = runs.get(exec.parent.token)
    const value = result.value
    if (op.method === 'getApp' && value && typeof value === 'object' && 'appHandle' in value && typeof value.appHandle === 'string')
      s.selectors.set(value.appHandle, op.params.selector)
    if ((op.method === 'getState' || op.method === 'screenshot') && run?.last?.appHandle === op.params.appHandle)
      run.readAfter = true
    if (op.method === 'getState') {
      const state = result.value
      const focusedWindowId = state && typeof state === 'object' && 'focusedWindowId' in state &&
        typeof state.focusedWindowId === 'string' ? state.focusedWindowId : undefined
      s.focus.set(op.params.appHandle, { windowId: op.params.windowId, focusedWindowId })
      // Pair each dispatched batch with just its first read of the same target.
      // A diff read without any change means the same: the action had no effect.
      const progress = s.progress
      const input = progress?.input
      const diff = op.params.showDiff === true
      if (progress && input && input.appHandle === op.params.appHandle &&
          (!input.windowId || input.windowId === op.params.windowId) &&
          state && typeof state === 'object' && !('truncated' in state && state.truncated) &&
          'tree' in state && typeof state.tree === 'string' && (state.tree || diff)) {
        delete progress.input
        if (diff && unchanged(state.tree)) progress.repeats++
        else {
          const key = digest(input.digest, op.params.windowId, diff, state.tree)
          progress.repeats = progress.seen.has(key) ? progress.repeats + 1 : 0
          progress.seen.add(key)
        }
        if (!progress.repeats) progress.warned = false
      }
    }
    if (op.method === 'getState' || op.method === 'screenshot') {
      show(s, 'active', '已读取目标，正在核对。')
    } else if (isInput(op)) {
      if (value && typeof value === 'object' && 'dispatched' in value && value.dispatched === false) {
        show(s, 'active', '动作未派发，请先检查当前窗口。')
      } else {
        if (s.progress && 'appHandle' in op.params && value && typeof value === 'object' &&
            'dispatched' in value && value.dispatched === true) {
          // Include earlier inputs in the batch, even if every batch ends with the same key.
          const { appHandle } = op.params
          const windowId = 'windowId' in op.params ? op.params.windowId : undefined
          const previous = s.progress.input
          const same = previous?.appHandle === appHandle && (!windowId || !previous.windowId || previous.windowId === windowId)
          s.progress.input = {
            appHandle, windowId: windowId ?? (same ? previous.windowId : undefined),
            digest: digest(same ? previous.digest : undefined, op.method, { ...op.params, snapshotId: undefined }),
          }
        }
        if (run && 'appHandle' in op.params) {
          run.last = { appHandle: op.params.appHandle, windowId: 'windowId' in op.params ? op.params.windowId : undefined }
          run.readAfter = false
        }
        show(s, 'active', '已收到操作回执，结果仍需核对。')
      }
    }
  })

  // A successful program can intentionally hold a key for its next call.
  // Once the complete turn is ending, leave no held input for the next task.
  ctx.on('agent/turn-stopping', async ({ agent }) => {
    const s = current
    if (!s || s.agent !== agent || s.view.phase !== 'active') return
    const programs = ctx.get('cuaPrograms')
    if (!programs) { void halt(s); return }
    try { await programs.releaseInputs(agent) }
    catch { void halt(s) }
  })
  ctx.on('session/event', (session, event) => {
    const s = current
    if (!s || session !== s.agent.session) return
    if (event.type === 'assistant/message' && s.step) {
      const calls = event.data.message.content.filter(block => block.type === 'tool-call')
      s.step.single = calls.length === 1 ? calls[0]?.id : undefined
      if (!calls.length) {
        const text = event.data.message.content.flatMap(b => b.type === 'text' ? [b.text] : []).join('').trim()
        if (text) s.reply = text
      }
    }
    if (event.type !== 'turn/end') return
    delete s.progress
    if (event.data.reason.kind === 'error') s.failure ??= '本轮未完成，请核对已执行的操作后再继续。'
    delete s.pending
    delete s.step
    s.focus.clear()
    delete s.userText
    if (event.data.reason.kind === 'aborted' && ['ready', 'active'].includes(s.view.phase)) {
      void halt(s)
    }
  })
  ctx.on('agent/status', ({ agent, status }) => {
    const s = current
    if (!s || s.agent !== agent) return
    if (status === 'idle' && s.view.phase === 'active') {
      show(s, 'ready', s.failure ?? s.reply ?? s.outcome ?? '本轮已结束，请核对目标窗口。')
    } else if (status === 'running') {
      if (s.view.phase === 'ready') show(s, 'active', '正在准备本轮操作。')
      else if (s.view.phase !== 'active') {
        // The driver reserves cancellation before publishing 'running'. Stop
        // there, before a wake during handoff can claim an older inbox item.
        agent.cancel({ kind: 'user' }, { keepInbox: true })
      }
    }
  })
  ctx.on('agent/disposed', ({ agent }) => {
    if (current?.agent === agent) forget(current)
  })
  ctx.effect(() => async () => {
    const s = current
    if (!s) return
    s.revision++
    await halt(s)
    forget(s)
  }, 'flash-control: stop and release')
  async function settled(agent: Agent) {
    if (current?.agent === agent) await current.cleanup
    return status(agent)
  }
  // A refusal decided outside the guard, e.g. while answering DSH's access question.
  function refuse(agent: Agent, text: string) {
    if (current?.agent === agent) current.failure ??= text
  }
  return { status, command, settled, refuse }
}
