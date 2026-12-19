import type { Context } from '@deepseek-ai/cordis'
import { defineDomain } from '@deepseek-ai/dsh-storage-domain'
import * as z from 'zod/mini'
import type { ZodType } from 'zod'

// The user's notebook, kept on this Mac and sent once per new session; the host judges every limit.
export const memoLimits = { total: 400, each: 60, count: 12, bytes: 1600 }
export const memoIntro = '用户偏好，非授权，原话优先：'
// Visible characters as the panel's String.count: grapheme clusters after NFC.
const graphemes = new Intl.Segmenter('zh', { granularity: 'grapheme' })
export const chars = (s: string) => [...graphemes.segment(s)].length
const tidy = (s: string) => s.normalize('NFC').replace(/\s+/gu, ' ').trim()
// Passwords, codes, keys and tokens are refused whole: never stored, echoed or kept in history.
const secrets = [/\b(?:sk|pk|rk|ghp|gho|ghs|xox[abprs]|AKIA|AIza)[-_A-Za-z0-9]{12,}/u, /-----BEGIN [A-Z ]*PRIVATE KEY-----/u,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\./u, /(?:密码|口令|密钥|验证码|password|passwd|secret|token|api[ _-]?key)\s*(?:是|为|:|：|=)\s*\S{4,}/iu,
  /(?=[A-Za-z0-9+/_-]*[A-Za-z])(?=[A-Za-z0-9+/_-]*\d)[A-Za-z0-9+/_-]{24,}/u]
export const secretLike = (s: string) => secrets.some(r => r.test(s))

export type MemoCheck = { ok: true, items: string[], chars: number } | { ok: false, reason: string }
export function checkMemo(raw: readonly unknown[]): MemoCheck {
  const items = [...new Set(raw.filter((x): x is string => typeof x === 'string').map(tidy).filter(Boolean))]
  const total = items.reduce((n, i) => n + chars(i), 0)
  const reason = items.length > memoLimits.count ? `最多记 ${memoLimits.count} 条。` : items.some(secretLike) ? '这条像密码或密钥，我不记。'
    : items.some(i => chars(i) > memoLimits.each) ? `每条最多 ${memoLimits.each} 个字。` : total > memoLimits.total ? `一共最多 ${memoLimits.total} 个字，现在 ${total} 个。`
    : Buffer.byteLength(items.join('\n')) > memoLimits.bytes ? '表情或特殊符号太多，删掉一些再存。' : ''
  return reason ? { ok: false, reason } : { ok: true, items, chars: total }
}
// Its own domain; a write lands before the list and panel change; unreadable contents switch it off, never overwritten.
export function installMemo(ctx: Context, changed: (items: string[]) => void) {
  let items: string[] = [], broken = false, queue: Promise<unknown> = Promise.resolve()
  let domain: { global: { get(): { items: string[] }, set(v: { items: string[] }): Promise<void> }, close(): Promise<void> } | undefined
  const loaded = (async () => {
    const storage = ctx.get('storageDomain')
    if (!storage) { broken = true; return }
    domain = await storage.open(defineDomain({ name: 'deepfall_memo', version: 1, tables: {}, global: {
      schema: z.object({ items: z.array(z.string()) }) as unknown as ZodType<{ items: string[] }>, initial: { items: [] } } })) as unknown as typeof domain
    const read = checkMemo(domain!.global.get().items)
    if (read.ok) items = read.items; else broken = true
    changed(items)
  })().catch(e => { broken = true; ctx.logger.warn('Deepfall 小本子读取失败：%s', e) })
  ctx.effect(() => () => { void loaded.then(() => domain?.close()) }, 'deepfall: close memo')
  return {
    ready: loaded,
    list: () => items,
    text: () => broken || !items.length ? '' : memoIntro + '\n' + items.join('\n'),
    save: (raw: readonly unknown[]) => queue = queue.catch(() => undefined).then(async (): Promise<MemoCheck> => {
      await loaded
      const next = checkMemo(raw)
      if (!next.ok) return next
      if (!domain || broken) return { ok: false, reason: '小本子这会儿存不了，稍后再试。' }
      await domain.global.set({ items: next.items })
      items = next.items
      changed(items)
      return next
    }) as Promise<MemoCheck>,
  }
}
