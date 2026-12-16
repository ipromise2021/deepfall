import { randomUUID } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-agent-default-model'
import type {} from '@deepseek-ai/dsh-agent-preset-registry'
import { brandString } from '@deepseek-ai/dsh-brand'
import { buildSessionHeader, checkSessionLog, type SessionId } from '@deepseek-ai/dsh-session'
import { ArraySessionData } from '@deepseek-ai/dsh-session-data'
import type {} from '@deepseek-ai/dsh-working-directory'

export async function openPanelSession(ctx: Context): Promise<{ agent: Agent, close: () => Promise<void> }> {
  const presets = ctx.get('agentPresets')
  const defaults = ctx.get('agentDefaultModel')
  const directory = ctx.get('workingDirectory')
  const service = ctx.get('sessionData')
  if (!presets || !defaults || !directory || !service) throw Error('DSH 标准会话服务尚未就绪，请稍后再试。')

  // Keep the panel out of the workspace tree and give its log no persistent writer.
  const id = brandString<SessionId>(`deepfall-${randomUUID()}`)
  const { id: agentPreset } = await presets.resolve('standard')
  const header = buildSessionHeader(id, { cwd: directory.defaultDirectory, agentPreset, origin: 'side' })
  const data = new ArraySessionData(checkSessionLog(id, header, undefined, undefined, 'snapshot'), service)
  const handle = await ctx.agents.createFromData(data, {
    mode: 'create',
    // The existing start command pins Flash before the first turn. No model-switch notices.
    agentOptions: defaults.currentSelection(),
    async setup(agentCtx) {
      await presets.mount(agentCtx, agentPreset)
    },
  })
  return { agent: handle.agent, close: () => handle.dispose() }
}
