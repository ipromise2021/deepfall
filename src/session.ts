import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-agent-default-model'
import type {} from '@deepseek-ai/dsh-agent-preset-registry'
import { brandString } from '@deepseek-ai/dsh-brand'
import { buildSessionHeader, checkSessionLog, type SessionId } from '@deepseek-ai/dsh-session'
import { ArraySessionData } from '@deepseek-ai/dsh-session-data'
import { open } from './control.ts'
import { program } from './desktop.ts'

// An empty directory outside the home tree: no project files to scan and no
// AGENTS.md or CLAUDE.md up the chain. DSH's sandbox writes only here and /tmp.
const cwd = '/tmp/deepfall-cwd'
// dsh-system-prompt PERSONA_PREFIX_SECTION; importing the value would bundle the package.
const persona = 'deployment:persona-prefix'
const identity = '你是 Deepfall，在用户的 Mac 上替用户操作桌面应用的助手。按用户在悬浮窗里的原话，直接在眼前的应用里完成任务，并用一两句纯文本回复已核实的结果。'
// Sections this panel keeps: identity, computer use (DSH and Deepfall), the
// program SDK and the guidance of tools it allows. Others are emptied, which
// withdraws them; restricted tools already drop their own guidance.
const kept = new Set(['harness:identity', persona, 'computer-use:dsh-cua', 'flash-control:desktop', 'tools:ptc-only', 'tools:sdk',
  'tool:jobs', ...[program, ...open].map(name => `tool:${name}`)])

export async function openPanelSession(ctx: Context): Promise<{ agent: Agent, close: () => Promise<void> }> {
  const presets = ctx.get('agentPresets')
  const defaults = ctx.get('agentDefaultModel')
  const service = ctx.get('sessionData')
  if (!presets || !defaults || !service) throw Error('DSH 标准会话服务尚未就绪，请稍后再试。')

  // Give the panel's log no persistent writer.
  const id = brandString<SessionId>(`deepfall-${randomUUID()}`)
  const { id: agentPreset } = await presets.resolve('standard')
  mkdirSync(cwd, { recursive: true })
  const header = buildSessionHeader(id, { cwd, agentPreset, origin: 'side' })
  const data = new ArraySessionData(checkSessionLog(id, header, undefined, undefined, 'snapshot'), service)
  const handle = await ctx.agents.createFromData(data, {
    mode: 'create',
    // The existing start command pins Flash before the first turn. No model-switch notices.
    agentOptions: defaults.currentSelection(),
    async setup(agentCtx) {
      await presets.mount(agentCtx, agentPreset)
      agentCtx.systemPrompt.section({ name: persona, order: agentCtx.systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX'), text: identity })
      agentCtx.on('system-prompt/assemble', async (_assembly, _context, next) => {
        const assembly = await next()
        return { ...assembly, sections: assembly.sections.map(s => kept.has(s.name) || s.retire ? s : { ...s, text: '' }) }
      })
    },
  })
  return { agent: handle.agent, close: () => handle.dispose() }
}
