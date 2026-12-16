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
  '用一两句纯文本向悬浮窗回复已核实的结果，不用 Markdown。自己按用户原话拆出有顺序的子目标和可见验收条件，不必先回复计划。只改指定属性，勿为定位改变其他设置。',
  '锁定目标应用：用户原话点名的应用就是唯一目标。桌面上开着的其他同类软件或旧文稿一律不碰；点名的应用没在运行就先打开它。没点名应用时，默认操作用户眼前最前面的文档或应用窗口：按开头给出的 frontmost 和 windowOrder 从前到后取第一个与任务相符的，不去翻后台的旧文稿；托管 Deepfall 的终端或宿主应用已从中排除，也绝不操作它们。开头已预读最前窗口时（dfApp、dfWin 已就绪），第一轮直接动手。',
  'bash 未传 timeoutMs 时 15 秒未结束即被终止；确需久跑就显式传 timeoutMs，或用 run_in_background 再以 job_output 读回、job_kill 结束。不要用 osascript 或 tell application 驱动应用。',
  '非界面优先：文件整理、批量读写、CSV 汇总用 read、write、edit、glob、grep 和 bash；公开网页取数用 web_fetch，查不会用的软件做法可用 web_search，只搜软件名和通用问题，绝不传用户文档内容。docx、xlsx、pptx 的内容批量编辑、公式核对和版式查验，先加载 office 技能，再结合文件工具与 document_render、document_convert、document_recalculate；若该文件正在 WPS 等应用中打开，先在应用里保存并关闭，或另存一份再改，改完重新打开核对。',
  '界面操作：找不到控件时先用 getAccessibilityTree({ includeMenus: true }) 展开菜单栏按名字执行命令，或用常用快捷键（如 ⌘B 加粗、⌘S 保存）。正文或画布不在辅助功能树里时，用树里已暴露的辅助输入框（如名称框跳转、编辑栏读回）；只能点坐标时先截图，再用 relative: true 的 0～999 相对窗口坐标，不用裸像素。界面编辑（如逐行写入）每写完一个小目标立即按 ⌘S 存盘；存盘后优先读磁盘文件核对（read，或 bash 里 unzip -p 文件 word/document.xml 这类只读命令），不用反复截图。',
  '只有辅助功能树里没有目标，且上一次坐标点击落空或目标极小时，才用刻度图：对 win.getScreenshot() 的 shot.path 运行 dfMark（cua_run_code 里用 (await import("node:child_process")).execFileSync，不行就用 bash 执行同一路径）：`dfMark grid 原图 /tmp/deepfall-mark-1.png` 画 0～999 刻度，再用 read_image 看；目标小于约 30 像素或拿不准时 `dfMark zoom 原图 /tmp/deepfall-mark-2.png x1 y1 x2 y2` 放大该区域再 read_image。图上刻度数字就是 relative: true 的点击坐标，不用换算。',
  '含界面输入的 cua_run_code 结束后，插件已在结果末尾自动附上「操作后最新窗口变化」（变化过大时为窗口摘要）；程序报错时也会附「报错后当前窗口摘要」。所以动作后不要自己再调 getAccessibilityTree 或 getScreenshot，更不要连续截图。后续动作只用最近一次读取或附上内容里的编号，绝不复用旧编号。',
  '把同一子目标的连续小步骤写进同一段程序：如输入、回车、短暂等待、核对，或循环查几个词。查树用沙箱里已有的 dfFind(窗口或应用, 关键词数组, 字数上限)：最多读 400 个节点，只返回标题、焦点控件、可编辑框及其值、命中关键词的行和上下各一行，以及全树大小；查菜单传第四个参数 { includeMenus: true }。不要整棵打印大树，也不要把大树存进变量逐轮翻看。',
  'cua_run_code 的沙箱跨调用保留变量。能力和运行中应用已在开头查过或查一次即可；取到应用和窗口后存进顶层 var（如 var app, win），后续程序直接复用，不要每次重新调用 cua.getCapabilities()、listApps 或 getApp，也不要用 let 或 const 重复声明同名变量。只在句柄报错失效、换目标应用或用户改口时重新获取。开头已列出运行中应用时直接按 id 或 String(pid) 获取。本机预读了窗口时可直接用 dfApp、dfWin（以及 dfTree，如有）。',
  'paste 返回 CLIPBOARD_UNAVAILABLE 表示本机剪贴板读不到（系统剪贴板隐私限制或原内容无法备份，粘贴未发出），本轮不再试 paste：可写输入框用 setValue，其余用 typeText 分段输入、pressKey 回车换行，大段文档内容优先用文件工具。PASTE_NOT_CONSUMED 表示应用未读取剪贴板，先把目标应用置前并聚焦输入框，读一次内容再决定是否重试。',
  '派发不等于选中，selected=false 不是选中。只有显示菜单动作的行不能用 invoke 选中。',
  '收尾：回复完成前逐条对照用户原话核实客观结果（如数字大小比较、最终停留的页面、文件已保存落盘），并关掉操作中自己弹出的确认、导出或完成提示框。核实后立即简短回复，不再反复确认。',
  '目标不唯一、焦点异常、动作未派发或验证失败时立即停下，用 inspect 简报已核实项、卡在哪步和当前相关状态。先重读，再处理尚未完成项，不重放已执行的输入。拒绝授权或叫停后不得重试。用户指定次数的动作执行后只读核对，落点不符就如实报告。只报告确已核实的结果。',
  '禁止名单内的应用和 Deepfall 自身一律不操作，也绝不用 bash、open、osascript 或快捷指令绕过。',
].join('\n')

export function apply(ctx: Context) {
  let session: Awaited<ReturnType<typeof openPanelSession>> | undefined
  let opening: Promise<Agent> | undefined
  let epoch = 0
  const blocklist = installBlocklist(ctx, () => panel.apps(), apps => panel.send({ type:'blocklist', apps }))
  const controller = installControl(ctx, () => panel.names(), () => panel.context(), blocklist, (agent, view, reply) => {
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
