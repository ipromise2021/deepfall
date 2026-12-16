import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-api-session-controller'
import type {} from '@deepseek-ai/dsh-host-webserver'
import type {} from '@deepseek-ai/dsh-client-connection'
import type {} from '@deepseek-ai/dsh-agent-preset-registry'
import type {} from '@deepseek-ai/dsh-system-prompt'
import type {} from '@deepseek-ai/dsh-session-log-deepseek'
import type {} from '@deepseek-ai/dsh-cua'
import { CUA_FIRST_USE_ACK, isCuaFirstUseQuestion } from '@deepseek-ai/dsh-cua/src/first-use.ts'
import type {} from '@deepseek-ai/dsh-user-questions'
import { readFileSync } from 'node:fs'
import { AsyncLocalStorage } from 'node:async_hooks'
import { checkRoutes, prepareFlash } from './model.ts'
import { installPanel } from './panel.ts'
import { openPanelSession } from './session.ts'
import { installControl } from './control.ts'

export const name = 'flash-control'
export const inject = ['agents', 'tools', 'systemPrompt', 'llm']

// Freefall 736c837, src/freefall/audio/utterance.py. Only the explicit control input is eligible.
const stopPhrase = /^(停|停止|停下|别动|取消)(?:\s+\1){0,2}$/u
const actions = ['submit', 'status', 'start', 'stop', 'pause', 'redirect', 'takeover', 'resume', 'disable', 'permissions', 'allowApps', 'askApps'] as const
type Action = typeof actions[number]
type Input = { sessionId: SessionId; action: Action; text?: string }

// DSH provides the platform API guidance. Include the matching full skill
// once in this private session only, without changing the host catalog.
const guidance = [
  '下方已完整提供 computer-use 技能全文。使用 cua 前请在这里通读并遵守，无需另找工具读取。',
  readFileSync(new URL('./computer-use.md', import.meta.url), 'utf8'),
  'Deepfall 仅使用内置 cua_run_code 进行通用电脑操作。用一两句纯文本向悬浮窗回复已核实的结果，不用 Markdown。不要操作 Deepfall 自己。',
  '自己按用户原话拆出有顺序的子目标和可见验收条件。不必先回复计划。陌生界面优先查现场控件、菜单、标出的快捷键和本机帮助。只改指定属性，勿为定位改变其他设置。控件足够就不截图。',
  '低干扰后台操作尽量在一次 cua_run_code 内串行 await。动作和结果核对写在一起，用最新控件树核对结果区而非只看输入框，异步刷新可在这次调用内短暂等待、有限次重读。前台或系统输入仍限一次手势或一个字段。切换窗口重新定位。',
  '只有后续步骤依赖逐项导航历史时，才需防止应用合并快速变化的记录。实时预览出现不代表已独立记入历史。优先使用能明确留下记录的控件，否则在同一程序内用 setTimeout 将相邻两次修改间隔约 3.5 秒，期间核对结果。普通输入无需此等待。用户指定次数的动作执行后只读核对，落点不符就如实报告，不逆向重试或另走捷径。',
  '已返回运行中应用候选时，按用户指令消歧后直接用对应 id 或 String(pid) 获取应用、定位窗口并读树，无需重复发现。只有本轮预读了窗口才有 dfApp、dfWin 和 dfTree，跨轮或改口重新观察。',
  '从最新树按角色、名称和上下文唯一定位，已满足就跳过。界面变化后在程序内 await 目标窗口.getAccessibilityTree({details:true}) 重找控件，勿复用旧编号。派发不等于选中，selected=false 不是选中。只有显示菜单动作的行不能用 invoke 选中。已核实全部结果立即简短回复，不再截图或反复确认。',
  '目标不唯一、焦点异常、动作未派发或验证失败时立即结束本批，用 inspect 简报已核实项、卡在哪步和当前相关状态。先重读，再处理尚未完成项，不重放整批或重复未确认的输入。拒绝授权或叫停后不得重试。只报告确已核实的结果。',
  '工作表有明确单元格选区时，优先按行列差用方向键定位，核对目标选区后一次输入、回车确认并回读目标单元格。避免按坐标猜格子。',
  '在 Mac 文本编辑的具名文稿末尾逐行追加用 deepfall_append_lines，独立原文行用 lastLines 引用。原位替换唯一一处文字用 deepfall_replace_text。两者已核对焦点和结果，若是最后一步且无需再回答可传 finalAction:true。',
].join('\n')

export function apply(ctx: Context) {
  let session: Awaited<ReturnType<typeof openPanelSession>> | undefined
  let opening: Promise<Agent> | undefined
  let epoch = 0
  const controller = installControl(ctx, () => panel.names(), (agent, view, reply) => {
    if (session?.agent !== agent) return
    if (reply === undefined || view.phase !== 'active') {
      panel.send({ type:'status', phase:view.phase, detail:notices.get(agent) ?? (reply ? '就绪' : view.detail), allowApps:allowApps.has(agent) })
    }
    if (view.phase === 'blocked' || (view.phase === 'paused' && !view.detail.startsWith('已暂停'))) panel.send({type:'error',text:view.detail})
    if (reply) panel.send({ type:'reply', text:reply.replace(/^本机操作 · /, '') })
  })
  const notices = new WeakMap<Agent, string>()
  const missing = new WeakMap<Agent, 'accessibility' | 'screenRecording'>()
  const starting = new WeakSet<Agent>()
  const enabled = (a: Agent) => controller.status(a).phase !== 'off'
  const allowApps = new WeakSet<Agent>()
  const declined = new WeakMap<Agent, Set<string>>()
  const selecting = new AsyncLocalStorage<Agent>()

  // Bind the answer to the actual nested CUA selection, not merely its display name
  // or a question ID. An explicit refusal still goes to DSH on later selections.
  ctx.on('tools/execute', (exec, next) => {
    const op = exec.arguments as { method?: string } | null
    return exec.agent && exec.parent && exec.name === 'cua' && op?.method === 'getApp' && enabled(exec.agent)
      ? selecting.run(exec.agent, next) : next()
  })
  ctx.on('user-questions/request', async ({ agent, questions, signal }, next) => {
    const q = questions[0]
    if (!agent || agent !== session?.agent || signal?.aborted || controller.status(agent).phase !== 'active'
        || questions.length !== 1 || !q) return next()
    if (selecting.getStore() === agent && isCuaFirstUseQuestion(q)) {
      const acknowledged = await panel.approve(
        '电脑操作默认逐个询问应用授权，尽量在后台进行。接管鼠标或键盘需另行同意。随时可点「停止」。\n请在「插件 → 自动电脑操作」中授予辅助功能和屏幕录制权限。也可在这里开关此功能、管理应用权限和偏好。\n点「知道了」仅确认已读。',
        signal, 'firstUse')
      // DSH records even an empty answer as a dismissal.
      signal?.throwIfAborted()
      if (!acknowledged || session?.agent !== agent || controller.status(agent).phase !== 'active')
        throw Error('尚未确认首次使用说明。')
      return { answers: [{ id:q.id, selected:[CUA_FIRST_USE_ACK] }] }
    }
    if (q.intent?.kind !== 'approval') return next()
    if (q.id === 'cua-system-input') {
      const ok = await panel.approve('允许本次对话使用系统鼠标和键盘？这会影响你正在使用的窗口。', signal)
      return { answers: [{ id:q.id, selected:[ok ? q.intent.approve : q.intent.reject] }] }
    }
    if (selecting.getStore() !== agent || q.id !== 'cua-app-access'
        || q.intent.approve !== 'Allow for this session' || !q.intent.subject?.name) return next()
    const app = q.intent.subject.name, reject = q.intent.reject
    if (allowApps.has(agent) && !declined.get(agent)?.has(app)) {
      return { answers: [{ id: q.id, selected: [q.intent.approve] }] }
    }
    const allowed = await panel.approve('允许本次对话查看和操作「' + app + '」？', signal)
    if (!allowed && !signal?.aborted) {
      const names = declined.get(agent) ?? new Set<string>()
      declined.set(agent, names.add(app))
    }
    return { answers: [{ id: q.id, selected: [allowed ? q.intent.approve : reject] }] }
  }, { prepend: true })

  ctx.inject(['sessionLogDeepSeek'], scope => {
    scope.sessionLogDeepSeek.registerExclusion(({ sessionId }) => {
      const agent = scope.agents.get(sessionId)
      return !!agent && enabled(agent)
    })
  })

  function updatePermissions(agent: Agent, state: {accessibility: boolean; screenRecording: boolean}) {
    if (!state.accessibility) missing.set(agent, 'accessibility')
    else if (!state.screenRecording) missing.set(agent, 'screenRecording')
    else missing.delete(agent)
  }

  async function setup(permission: unknown, signal: AbortSignal) {
    const cua = ctx.get('cuaAccess')
    if (!cua) return { enabled: false as const }
    const state = await cua.systemStatus()
    signal.throwIfAborted()
    if (state.platform !== 'darwin') throw Error('当前版本只支持 Mac。')
    if (permission === 'next') permission = state.accessibility ? 'screenRecording' : 'accessibility'
    const result = (permission === 'accessibility' || permission === 'screenRecording') && !state[permission]
      ? await cua.requestPermission(permission, 'zh-CN') : state
    if (result.platform !== 'darwin') throw Error('当前版本只支持 Mac。')
    return { enabled: true as const, accessibility: result.accessibility, screenRecording: result.screenRecording }
  }

  ctx.systemPrompt.section({
    name: 'flash-control:desktop', order: ctx.systemPrompt.getSectionOrder('TOOL_COMPUTER_USE') + 1,
    text: ({ agent }) => agent && enabled(agent) ? guidance : '',
  })

  ctx.on('agent/pre-step', async ({ agent, modelSelection }, next) => {
    if (!enabled(agent)) return next()
    try { checkRoutes(ctx, modelSelection) }
    catch {
      notices.set(agent, '模型设置已改变，已请求暂停。请核对 Flash 和标题、摘要设置。')
      void controller.command(agent, 'pause').catch(() => notices.set(agent, '未确认停稳，请核对当前窗口。'))
      return { kind: 'reject' }
    }
    return next()
  }, { global: true })

  async function command(agent: Agent, request: Input, signal: AbortSignal) {
    let { action, text } = request
    if (action === 'redirect' || action === 'submit') {
      const phrase = text?.trim()
      if (!phrase) throw Error('请输入新的操作要求。')
      if (stopPhrase.test(phrase.normalize('NFKC').replace(/[。！!.?？]+$/u, ''))) action = 'stop'
    }
    if (action === 'start') {
      if (enabled(agent) || starting.has(agent)) throw Error('本会话已开启或正在开启。')
      if (ctx.agents.turnBoundaryOf(agent.session).lastTurn !== 0) throw Error('请新建一个空白的标准会话。')
      const preset = agent.ctx.get('agentPresets')?.composedPreset(agent.ctx)
      if (preset && preset !== 'standard') throw Error('请在标准会话中开启 Flash 电脑操作。')
      const cua = ctx.get('cuaAccess')
      if (!cua || !ctx.get('cuaPrograms')) throw Error('请先在 DSH 内置插件中开启「自动电脑操作」。')
      starting.add(agent)
      try {
        const [choice, permissions] = await Promise.all([prepareFlash(ctx, agent, signal), cua.systemStatus()])
        signal.throwIfAborted()
        if (!starting.has(agent) || agent.status !== 'idle' || ctx.agents.turnBoundaryOf(agent.session).lastTurn !== 0)
          throw Error('会话状态已改变，请在空白会话重新开启。')
        if (permissions.platform !== 'darwin') throw Error('当前版本只支持 Mac。')
        updatePermissions(agent, permissions)
        notices.delete(agent)
        const original = agent.model.current()
        agent.model.select(choice)
        try { await controller.command(agent, 'start') }
        catch (error) { if (original) agent.model.select(original); throw error }
      } finally { starting.delete(agent) }
    } else if (action === 'allowApps' || action === 'askApps') {
      const phase = controller.status(agent).phase
      if (action === 'askApps') allowApps.delete(agent)
      else {
        if (agent.status !== 'idle' || (phase !== 'ready' && phase !== 'paused')) throw Error('请在当前对话开启 Deepfall 并等操作停稳。')
        allowApps.add(agent)
      }
    } else if (action === 'permissions') {
      if (!enabled(agent) || agent.status !== 'idle') throw Error('请在任务停稳后检查授权。')
      const state = await setup('next', signal)
      if (!state.enabled) throw Error('请先在 DSH 内置插件中开启「自动电脑操作」。')
      updatePermissions(agent, state)
    } else if (action !== 'status') {
      starting.delete(agent)
      if (action === 'resume' || action === 'redirect' || action === 'submit') {
        const current = agent.model.current()
        if (!current) throw Error('请先选择 Flash。')
        checkRoutes(ctx, current)
      }
      await controller.command(agent, action, text)
      if (action === 'disable') { notices.delete(agent); allowApps.delete(agent) }
    }
    const status = await controller.settled(agent)
    const note = notices.get(agent)
    if (status.phase === 'off') return status
    const permission = missing.get(agent)
    return {...status, allowApps: allowApps.has(agent), detail: [status.detail, note].filter(Boolean).join(' '),
      permission: permission === 'accessibility' ? '辅助功能' : permission ? '屏幕录制' : ''}
  }

  const call = (agent: Agent, action: Action, text?: string, signal = new AbortController().signal) =>
    command(agent, { sessionId: agent.session.id, action, text }, signal)

  async function start() {
    const handle = await openPanelSession(ctx)
    session = handle
    try {
      await call(handle.agent, 'start')
      return handle.agent
    } catch (e) {
      session = undefined
      await handle.close()
      throw e
    }
  }
  async function activeAgent() {
    if (opening) return opening
    if (session) return session.agent
    opening = start()
    try { return await opening } finally { opening = undefined }
  }
  async function end() {
    ++epoch
    if (opening) await opening.catch(() => undefined)
    const handle = session
    if (!handle) return
    const state = await call(handle.agent, 'disable')
    if (state.phase !== 'off') throw Error(state.detail)
    session = undefined
    await handle.close()
  }
  const panel = installPanel(ctx, async ({ action, text }) => {
    if (action === 'ready') {
      const agent = session?.agent
      panel.send({type:'status', ...(agent ? controller.status(agent) : {phase:'off', detail:'随时开始'}), allowApps:!!agent && allowApps.has(agent)})
      return
    }
    if (action === 'disable') { await end(); panel.send({type:'reply',text:''}); return }
    if (!['submit','pause','stop','resume','takeover','allowApps','askApps'].includes(action)) return
    const stop = ['stop','pause','takeover'].includes(action) ||
      (action === 'submit' && stopPhrase.test((text ?? '').normalize('NFKC').trim().replace(/[。！!.?？]+$/u,'')))
    if (stop && !opening && !session) return
    if (action === 'submit' && !text?.trim()) return
    const revision = ++epoch
    if (action === 'submit' || stop) panel.send({type:'reply',text:''})
    if (!opening && !session) panel.send({type:'status',phase:'active',detail:'连接 DeepSeek Flash…',allowApps:false})
    const agent = await activeAgent()
    if (revision !== epoch || agent !== session?.agent) return
    const state = await call(agent, action as Action, text)
    if (revision === epoch && session?.agent === agent && (action !== 'submit' || stop))
      panel.send({type:'status', ...state})
  }, end)
  ctx.effect(() => end, 'deepfall: dispose private session')

  ctx.inject(['connection','webServer'], scope => {
    scope.connection.rpc.handle('/flash-control', async (method, payload, signal, peer) => {
      try {
        if (peer.principal.kind !== 'owner') throw Error('仅当前用户能控制此会话。')
        signal.throwIfAborted()
        if (method === 'show') { panel.show(); return {ok:true,value:{}} }
        if (method === 'setup') {
          const input = payload as { permission?: unknown; sessionId?: SessionId }
          const state = await setup(input?.permission, signal)
          const agent = session?.agent
          if (!agent || !enabled(agent)) return { ok: true, value: state }
          if (state.enabled) updatePermissions(agent, state)
          return { ok: true, value: { ...state, phase: controller.status(agent).phase, allowApps: allowApps.has(agent) } }
        }
        if (method !== 'command') throw Error('无法识别的电脑操作指令。')
        const req = payload as Input
        if (req?.action === 'allowApps' || req?.action === 'askApps') {
          const agent = await activeAgent()
          const state = await call(agent, req.action, undefined, signal)
          panel.send({type:'status', ...state})
          return {ok:true, value:state}
        }
        throw Error('请从 Deepfall 悬浮窗发送操作要求。')
      } catch (err) {
        if (signal.aborted) throw err
        return {ok:false, error:{code:'flash-control/error', message:err instanceof Error ? err.message : '电脑操作未能执行。', details:{}}}
      }
    })
  })
}
