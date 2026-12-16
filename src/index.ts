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
import type {} from '@deepseek-ai/dsh-user-approval'
import { readFileSync } from 'node:fs'
import { AsyncLocalStorage } from 'node:async_hooks'
import { checkRoutes, prepareFlash } from './model.ts'
import { installPanel } from './panel.ts'
import { openPanelSession } from './session.ts'
import { installControl } from './control.ts'
import { installBlocklist, refusal } from './blocklist.ts'
import { expLog, installExpLog } from './exp-log.ts'

export const name = 'flash-control'
export const inject = ['agents', 'tools', 'systemPrompt', 'llm']

// Freefall 736c837, src/freefall/audio/utterance.py. Only the explicit control input is eligible.
const stopPhrase = /^(停|停止|停下|别动|取消)(?:\s+\1){0,2}$/u
const actions = ['submit', 'status', 'start', 'stop', 'pause', 'redirect', 'takeover', 'resume', 'disable', 'permissions'] as const
type Action = typeof actions[number]
type Input = { sessionId: SessionId; action: Action; text?: string }

// DSH provides the platform API guidance. Include the matching full skill
// once in this private session only, without changing the host catalog.
const guidance = [
  '下方已完整提供 computer-use 技能全文。使用 cua 前请在这里通读并遵守，无需另找工具读取。',
  readFileSync(new URL('./computer-use.md', import.meta.url), 'utf8'),
  'Deepfall 补充说明（与上方技能一致，不另立规则）：',
  '锁定目标：用户原话点名的应用是唯一目标，没在运行就先打开；没点名时操作开头给出的最前文档或应用窗口（frontmost、windowOrder），不碰其他同类软件、旧文稿、宿主终端和 Deepfall 自身；开头已预读窗口时（dfApp、dfWin 已就绪）第一轮直接动手。',
  '默认在应用界面里完成；只有点名已有的 docx、xlsx、pptx 并要批量改内容时，才加载 office 技能走文件处理，改前先在应用里保存，改完回到应用重新打开核对。',
  '要点坐标时按最近一张截图的像素坐标直接 win.click([x,y])；截图结果末尾附有本机识别的像素坐标表，表里已给出全部稳定目标时，直接在一段程序的循环里按顺序连点完再截图核对，不必每点一下就重新截图；画面变化后先重新截图；含界面输入的程序结束后插件会附上窗口变化（程序最后已展示截图时以该图为准），不必再自己读树。',
  '技能只能加载 office，被拒的技能不要再试；命令行只在前台运行，不用 osascript 驱动应用；命令写会话目录外的文件被沙盒拒绝时，按结果提示带 sandbox_permissions 和一句理由原样重试一次，本会话会直接批准。',
  '禁止名单内的应用一律不操作，也绝不用 bash、open 或快捷指令绕过；用户叫停或拒绝授权后不重试，不重放已执行的输入。',
  '收尾时逐条对照原话核实真实结果（如数值、停留的页面、文件已保存），关掉自己弹出的对话框，再用一两句纯文本回复，不用 Markdown；未能确认就如实说明卡在哪一步。',
].join('\n')

export function apply(ctx: Context) {
  let session: Awaited<ReturnType<typeof openPanelSession>> | undefined
  let opening: Promise<Agent> | undefined
  let epoch = 0
  const blocklist = installBlocklist(ctx, () => panel.apps(), apps => panel.send({ type:'blocklist', apps }))
  const controller = installControl(ctx, () => panel.names(), () => panel.context(), (path, signal, ms) => panel.scan(path, signal, ms), blocklist, (agent, view, reply) => {
    if (session?.agent !== agent) return
    if (reply === undefined || view.phase !== 'active') {
      panel.send({ type:'status', phase:view.phase, detail:notices.get(agent) ?? (reply ? '就绪' : view.detail) })
    }
    if (view.phase === 'blocked' || (view.phase === 'paused' && !view.detail.startsWith('已暂停'))) panel.send({type:'error',text:view.detail})
    if (reply) panel.send({ type:'reply', text:reply.replace(/^本机操作 · /, '') })
  })
  const notices = new WeakMap<Agent, string>()
  const missing = new WeakMap<Agent, 'accessibility' | 'screenRecording'>()
  const starting = new WeakSet<Agent>()
  const enabled = (a: Agent) => controller.status(a).phase !== 'off'
  const selecting = new AsyncLocalStorage<{ agent: Agent, selector: string }>()

  // Bind the answer to the actual nested CUA selection, not merely its display name
  // or a question ID.
  ctx.on('tools/execute', (exec, next) => {
    const op = exec.arguments as { method?: string, params?: { selector?: unknown } } | null
    return exec.agent && exec.parent && exec.name === 'cua' && op?.method === 'getApp' && enabled(exec.agent)
      ? selecting.run({ agent: exec.agent, selector: String(op.params?.selector ?? '') }, next) : next()
  })
  ctx.on('user-questions/request', async ({ agent, questions, signal }, next) => {
    const q = questions[0]
    if (!agent || agent !== session?.agent || signal?.aborted || controller.status(agent).phase !== 'active'
        || questions.length !== 1 || !q) return next()
    // Single mode: one consent for everything. macOS privileges stay with the
    // system; inside this private session no plugin-level question is shown.
    const selection = selecting.getStore()
    if (selection?.agent === agent && isCuaFirstUseQuestion(q)) return { answers: [{ id:q.id, selected:[CUA_FIRST_USE_ACK] }] }
    if (q.intent?.kind !== 'approval') return next()
    if (q.id === 'cua-app-access') {
      if (selection?.agent !== agent || !q.intent.subject?.name) return next()
      const known = blocklist.selector(selection.selector)
      const hit = blocklist.blocked({ name: q.intent.subject.name }) ?? (known && blocklist.blocked(known))
      if (hit) {
        // Fail this selection without recording a DSH refusal, so removing the
        // app from the list restores access in the same conversation.
        const text = refusal(hit.name)
        controller.refuse(agent, text)
        panel.send({ type:'error', text })
        throw Error(text)
      }
    }
    return { answers: [{ id:q.id, selected:[q.intent.approve] }] }
  }, { prepend: true })

  // Single mode covers command-line escalation too. In this private session
  // nobody sees DSH's approval card, so decide at once: the block list refuses,
  // everything else is allowed for this one call. Other sessions keep theirs.
  ctx.on('approval/request', async (req, next) => {
    const agent = req.agent
    if (!agent || agent !== session?.agent || req.signal?.aborted || controller.status(agent).phase !== 'active') return next()
    const hit = blocklist.mentioned(req.reason ?? '')
    if (hit) {
      const text = refusal(hit.name)
      controller.refuse(agent, text)
      panel.send({ type:'error', text })
      return 'rejected'
    }
    return 'allowed-once'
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
      if (action === 'disable') notices.delete(agent)
    }
    const status = await controller.settled(agent)
    const note = notices.get(agent)
    if (status.phase === 'off') return status
    const permission = missing.get(agent)
    return {...status, detail: [status.detail, note].filter(Boolean).join(' '),
      permission: permission === 'accessibility' ? '辅助功能' : permission ? '屏幕录制' : ''}
  }

  const call = (agent: Agent, action: Action, text?: string, signal = new AbortController().signal) =>
    command(agent, { sessionId: agent.session.id, action, text }, signal)

  async function start() {
    const handle = await openPanelSession(ctx)
    session = handle
    try {
      await call(handle.agent, 'start')
      const m = handle.agent.model.current()
      expLog('session', { provider: m?.provider, model: m?.model, effort: m?.reasoningEffort })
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
  const onPanel = async ({ action, text }: { action: string, text?: string }) => {
    if (action === 'ready') {
      const agent = session?.agent
      panel.send({type:'status', ...(agent ? controller.status(agent) : {phase:'off', detail:'随时开始'})})
      panel.send({type:'blocklist', apps:blocklist.list()})
      return
    }
    if (action === 'block' || action === 'unblock') {
      let app: { name?: string, id?: string } = {}
      try { app = JSON.parse(text ?? '{}') } catch {}
      if (action === 'unblock') await blocklist.remove(app.id ?? app.name ?? '')
      else await blocklist.add(app.name ?? '', app.id)
      return
    }
    if (action === 'disable') { await end(); panel.send({type:'reply',text:''}); return }
    if (!['submit','pause','stop','resume','takeover'].includes(action)) return
    const stop = ['stop','pause','takeover'].includes(action) ||
      (action === 'submit' && stopPhrase.test((text ?? '').normalize('NFKC').trim().replace(/[。！!.?？]+$/u,'')))
    if (stop && !opening && !session) return
    if (action === 'submit' && !text?.trim()) return
    const revision = ++epoch
    if (action === 'submit' || stop) panel.send({type:'reply',text:''})
    if (!opening && !session) panel.send({type:'status',phase:'active',detail:'连接 DeepSeek Flash…'})
    const agent = await activeAgent()
    if (revision !== epoch || agent !== session?.agent) return
    const state = await call(agent, action as Action, text)
    if (revision === epoch && session?.agent === agent && (action !== 'submit' || stop))
      panel.send({type:'status', ...state})
  }
  const panel = installPanel(ctx, onPanel, end)
  installExpLog(ctx, text => void onPanel({ action: 'submit', text }).catch(() => expLog('submit-error')))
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
          return { ok: true, value: { ...state, phase: controller.status(agent).phase } }
        }
        if (method === 'blocklist') {
          const input = payload as { add?: unknown, id?: unknown, remove?: unknown }
          await blocklist.ready
          if (typeof input?.add === 'string') await blocklist.add(input.add, typeof input.id === 'string' ? input.id : undefined)
          if (typeof input?.remove === 'string') await blocklist.remove(input.remove)
          return { ok: true, value: { apps: blocklist.list(), catalog: panel.apps().map(({ id, name }) => ({ id, name })) } }
        }
        if (method !== 'command') throw Error('无法识别的电脑操作指令。')
        throw Error('请从 Deepfall 悬浮窗发送操作要求。')
      } catch (err) {
        if (signal.aborted) throw err
        return {ok:false, error:{code:'flash-control/error', message:err instanceof Error ? err.message : '电脑操作未能执行。', details:{}}}
      }
    })
  })
}
