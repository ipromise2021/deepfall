import type { Context } from '@deepseek-ai/cordis'
import type { Agent, ModelSelection } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/cordis-plugin-loader'
import type {} from '@deepseek-ai/dsh-launch-environment'
import type {} from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-deepseek-account'
import type { CredentialRef } from '@deepseek-ai/dsh-credentials'
import { brandString } from '@deepseek-ai/dsh-brand'
import { defineDomain } from '@deepseek-ai/dsh-storage-domain'
import * as z from 'zod/mini'
import type { ZodType } from 'zod'
import { win } from './win.ts'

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

export const thinkingLevels = ['off', 'low', 'medium', 'high'] as const
export type Thinking = typeof thinkingLevels[number]
export const isThinking = (v: unknown): v is Thinking => thinkingLevels.includes(v as Thinking)

// The settings' thinking level, kept like the block list in one DSH storage
// domain of this profile. Low by default on the Mac: in the 0.22.0 retest the
// hard tasks passed 24 of 24 runs, against 12 of 24 with off, and short everyday
// ones took about as long. Windows has no such setting and stays off. DSH writes
// the file only once a level is picked, so whoever never picked one follows this
// default.
const standard: Thinking = win ? 'off' : 'low'
export function installThinking(ctx: Context) {
  let value = standard
  let domain: { global: { get(): { thinking: Thinking }, set(v: { thinking: Thinking }): Promise<void> }, close(): Promise<void> } | undefined
  const loaded = (async () => {
    const storage = ctx.get('storageDomain')
    if (!storage) return
    const opened = await storage.open(defineDomain({ name: 'deepfall_settings', version: 1, tables: {}, global: {
      schema: z.object({ thinking: z.enum(thinkingLevels) }) as unknown as ZodType<{ thinking: Thinking }>, initial: { thinking: standard } } }))
    domain = opened as unknown as typeof domain
    value = domain!.global.get().thinking
  })().catch(e => ctx.logger.warn('Deepfall 思考等级读取失败：%s', e))
  ctx.effect(() => () => { void loaded.then(() => domain?.close()) }, 'deepfall: close settings')
  return {
    get: async () => { await loaded; return value },
    set: async (next: Thinking) => { await loaded; value = next; await domain?.global.set({ thinking: next }) },
  }
}

export async function prepareFlash(ctx: Context, agent: Agent, signal: AbortSignal, thinking: Thinking = 'off') {
  const current = agent.model.current()?.provider
  const provider = !current || current === 'deepseek-official' ? await flashProvider(ctx) : current
  if (!provider) throw Error('还没连上 DeepSeek：在 Deepfall 设置里填好 API Key，或先登录 DeepSeek 官方账号。')
  const target: ModelSelection = { provider, model }
  checkRoutes(ctx, target)
  const listed = await ctx.llm.listModels(provider)
  if (!listed.some(m => m.id === model)) throw Error('未找到 Flash，请检查 DeepSeek 账号、API Key 和网络。')
  const info = await ctx.llm.resolveModelInfo(provider, model, signal)
  if (!info.inputModalities?.includes('image')) throw Error('当前 Flash 配置未提供图像输入。')
  // DSH lists the model's own efforts from least to most (DeepSeek: off, low,
  // high, max); the four levels take them in order, the highest when fewer.
  const efforts = info.reasoning?.efforts ?? []
  const effort = efforts[Math.min(thinkingLevels.indexOf(thinking), efforts.length - 1)]
  if (effort) target.reasoningEffort = effort.id
  await ctx.llm.resolveCallConfig(target, signal)
  signal.throwIfAborted()
  return target
}
