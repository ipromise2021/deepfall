import type { Context } from '@deepseek-ai/cordis'
import type { Agent, ModelSelection } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/cordis-plugin-loader'
import type {} from '@deepseek-ai/dsh-launch-environment'
import type {} from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-deepseek-account'
import type { CredentialRef } from '@deepseek-ai/dsh-credentials'
import { brandString } from '@deepseek-ai/dsh-brand'

const model = 'deepseek-flash'
const native = new Map([
  ['deepseek-official', '@deepseek-ai/dsh-llm-deepseek-api-key'],
  ['deepseek-account', '@deepseek-ai/dsh-llm-deepseek-account'],
])

// Only inspect routing fields. DSH owns credentials and makes all model calls.
function field(config: unknown, name: string) {
  if (!config || typeof config !== 'object') return undefined
  const value = Reflect.get(config, name)
  return typeof value?.get === 'function' ? value.get() : value
}

export function checkRoutes(ctx: Context, selection: Readonly<ModelSelection>) {
  const { provider } = selection
  if (!native.has(provider) || selection.model !== model) throw Error('本次任务仅支持官方 DeepSeek Flash。')
  const entries = ctx.get('loader')?.entries()
  if (!entries) throw Error('无法核实 DSH 模型配置。')
  let found = false
  for (const row of entries) {
    if (row.disabled) continue
    const name = row.options.name
    const config = row.fiber?.effectiveConfig ?? row.options.config
    if (name === native.get(provider)) {
      const url = field(config, 'baseURL') || ctx.get('launchEnvironment')?.get('DEEPSEEK_BASE_URL')?.value ||
        process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/anthropic'
      if (new URL(url).origin !== 'https://api.deepseek.com') throw Error('请选择 DeepSeek 官方服务地址。')
      found = true
    }
    // The panel mounts its own summarizer, which follows the session's model.
    if (!/^@deepseek-ai\/dsh-session-title-.*-llm$/.test(name)) continue
    const target = field(config, 'model'), source = field(config, 'provider')
    if ((target || source) && (target !== model || source !== provider)) {
      throw Error('标题或摘要另设了其他模型，请改为跟随当前会话。')
    }
  }
  if (!found) throw Error('当前环境没有启用官方 Flash 模型服务。')
}

// The isolated profile defaults to the API route even for account-only users.
// Check presence through DSH, never read a token or switch on a request error.
export async function flashProvider(ctx: Context) {
  const key = brandString<CredentialRef>('DEEPSEEK_API_KEY')
  if ((await ctx.get('credentials')?.describe(key))?.configured) return 'deepseek-official'
  if ((await ctx.get('deepseekAccount')?.getState())?.status === 'credential-stored') return 'deepseek-account'
  return undefined
}

export async function prepareFlash(ctx: Context, agent: Agent, signal: AbortSignal) {
  const current = agent.model.current()?.provider
  const provider = !current || current === 'deepseek-official' ? await flashProvider(ctx) : current
  if (!provider) throw Error('请用安装器的 --setup-key 设置 DeepSeek API Key，或先在 DSH 登录官方账号。')
  const target: ModelSelection = { provider, model }
  checkRoutes(ctx, target)
  const listed = await ctx.llm.listModels(provider)
  if (!listed.some(m => m.id === model)) throw Error('未找到 Flash，请检查 DeepSeek 账号、API Key 和网络。')
  const info = await ctx.llm.resolveModelInfo(provider, model, signal)
  if (!info.inputModalities?.includes('image')) throw Error('当前 Flash 配置未提供图像输入。')
  const efforts = info.reasoning?.efforts ?? []
  const effort = efforts.find(e => e.id === 'off') ?? efforts.find(e => e.id === 'low')
  if (effort) target.reasoningEffort = effort.id
  await ctx.llm.resolveCallConfig(target, signal)
  signal.throwIfAborted()
  return target
}
