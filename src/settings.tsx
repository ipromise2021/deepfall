import type { Context } from '@deepseek-ai/cordis'
import type { ConnectionHandle } from '@deepseek-ai/dsh-client-connection/client'
import type {} from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button, Input, Modal } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { useEffect, useRef, useState } from 'react'

type Permission = 'accessibility' | 'screenRecording'
type Setup = { enabled: boolean; phase?: string } & Partial<Record<Permission, boolean>>
type App = { name: string; id?: string }
type Blocklist = { apps: App[]; catalog: App[] }
type Change = { add?: string; id?: string; remove?: string }
export type SettingsApi = {
  showPanel(): Promise<void>
  readSetup(permission?: Permission, signal?: AbortSignal): Promise<Setup>
  blocklist(change?: Change, signal?: AbortSignal): Promise<Blocklist>
  openNative(): void
}

export function installSettings(ctx: Context, connection: ConnectionHandle): SettingsApi {
  const key = 'dsh-flash-control'
  const api: SettingsApi = {
    async showPanel() {
      const result = await connection.rpc.call('/flash-control', 'show', {})
      if (!result.ok) throw Error(result.error.message)
    },
    async readSetup(permission, signal) {
      const result = await connection.rpc.call('/flash-control', 'setup', { permission }, signal)
      if (!result.ok) throw Error(result.error.message)
      return result.value as Setup
    },
    async blocklist(change, signal) {
      const result = await connection.rpc.call('/flash-control', 'blocklist', change ?? {}, signal)
      if (!result.ok) throw Error(result.error.message)
      return result.value as Blocklist
    },
    openNative: () => ctx.get('pluginNavigation')?.openItem('ui-cua'),
  }
  ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
    name: 'plugins.bundle.config', key, inject: () => api,
  }, BundleSettings))
  ctx.slots.inject('plugins.bundle.activation', () => ctx.slots.register({
    name: 'plugins.bundle.activation', key,
  }, Welcome))
  return api
}

function Welcome({ onOpenDetails, onDismiss }: PropsRuntime<'plugins.bundle.activation'>) {
  return <Modal open title="开始使用 Deepfall" closeLabel="关闭" onClose={onDismiss} footer={<>
    <Button onClick={onDismiss}>稍后</Button>
    <Button variant="primary" onClick={onOpenDetails}>检查权限</Button>
  </>}>
    开启「自动电脑操作」，在 Mac 上允许辅助功能和屏幕录制。按 ⌥ 空格或点击屏幕顶部的 Deepfall 输入指令。
  </Modal>
}

const permissions = [['accessibility', '辅助功能', '读取控件、点击和输入'], ['screenRecording', '屏幕录制', '查看目标窗口的画面']] as const
const row = { display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' } as const
const muted = { color: 'var(--dsw-alias-label-secondary)', fontSize: 13, lineHeight: 1.6 }
const message = (e: unknown) => e instanceof Error ? e.message : '未能读取权限，请重试。'

function BundleSettings({ readSetup, blocklist, openNative, showPanel }: PropsRuntime<'plugins.bundle.config'> & InjectFace<SettingsApi>) {
  const [state, setState] = useState<Setup>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [retry, refresh] = useState(0)
  const pending = useRef(false)
  const [list, setList] = useState<Blocklist>()
  const [draft, setDraft] = useState('')
  useEffect(() => {
    // The floating panel menu edits the same list; keep this page in step.
    const controller = new AbortController()
    const load = () => blocklist(undefined, controller.signal).then(setList, e => { if (!controller.signal.aborted) setError(message(e)) })
    void load()
    const timer = setInterval(load, 3000)
    return () => { controller.abort(); clearInterval(timer) }
  }, [blocklist, retry])
  async function change(input: Change) {
    setError('')
    try { setList(await blocklist(input)); if (input.add) setDraft('') }
    catch (e) { setError(message(e)) }
  }
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      if (pending.current) return
      try {
        const info = await readSetup(undefined, controller.signal)
        if (!controller.signal.aborted && !pending.current) { setState(info); setError('') }
      } catch (e) { if (!controller.signal.aborted) setError(message(e)) }
    }
    void load()
    window.addEventListener('focus', load)
    return () => { controller.abort(); window.removeEventListener('focus', load) }
  }, [readSetup, retry])

  async function update(permission?: Permission) {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError('')
    try {
      if (permission) setState(await readSetup(permission))
    } catch (e) { setError(message(e)) }
    finally { pending.current = false; setBusy(false) }
  }
  return <section aria-label="Deepfall 权限" style={{ display: 'grid', gap: 16, fontSize: 14, lineHeight: 1.5 }}>
    <div style={row}>
      <div><strong>顶部悬浮窗</strong><div style={muted}>按 ⌥ 空格输入，回车发送，⇧ 回车换行。快捷键占用时试 ⌃ ⌥ 空格。</div></div>
      <Button variant="primary" onClick={() => void showPanel().catch(e => setError(message(e)))}>唤出 Deepfall</Button>
    </div>
    <div style={row}>
      <strong>Mac 系统权限</strong>
      <Button size="sm" disabled={busy} onClick={() => refresh(n => n + 1)}>重新检查</Button>
    </div>
    {error && <div role="alert" style={{ color: 'var(--dsw-alias-state-error-primary)' }}>{error}</div>}
    {!state && !error && <span role="status">正在检查权限…</span>}
    {state && !state.enabled && <span>请先在下方的「自动电脑操作」中开启服务。</span>}
    {state?.enabled && permissions.map(([id, label, hint]) =>
      <div style={row} key={id}>
        <div>{label}<div style={muted}>{hint}</div></div>
        {state[id] ? <span style={muted}>已允许</span> :
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void update(id)}>申请{label}</Button>}
      </div>)}
    <div style={{ display: 'grid', gap: 7, paddingBlock: 14, borderBlock: '1px solid var(--dsw-alias-border-l1)' }}>
      <strong>禁止操作的应用名单</strong>
      <span style={muted}>Deepfall 默认可直接查看和操作所有应用，不再逐个询问。加入名单的应用立即禁止操作，移除后立即恢复。悬浮窗菜单里的「禁止名单」与这里同步。</span>
      {list && !list.apps.length && <span style={muted}>当前为空，默认允许操作所有应用。</span>}
      {list?.apps.map(app => <div style={row} key={app.id ?? app.name}>
        <div>{app.name}{app.id && app.id !== app.name && <div style={muted}>{app.id}</div>}</div>
        <Button size="sm" variant="outline" onClick={() => void change({ remove: app.id ?? app.name })}>移除</Button>
      </div>)}
      <form style={row} onSubmit={e => { e.preventDefault(); if (draft.trim()) void change({ add: draft.trim() }) }}>
        <Input list="deepfall-apps" value={draft} placeholder="选择或输入应用名称、标识" aria-label="要禁止的应用"
          onChange={e => setDraft(e.target.value)} style={{ minWidth: 220 }} />
        <datalist id="deepfall-apps">
          {list?.catalog.map(app => <option key={app.id} value={app.name}>{app.id}</option>)}
        </datalist>
        <Button size="sm" variant="primary" type="submit" disabled={!draft.trim()}>添加</Button>
      </form>
    </div>
    <div style={row}>
      <strong>自动电脑操作</strong>
      <Button size="sm" variant="outline" onClick={openNative}>应用权限与系统键鼠</Button>
    </div>
  </section>
}
