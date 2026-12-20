// One window frame through DSH Computer Use, the process that holds screen recording, so macOS 27
// asks its "bypass the private window picker" question while the user is setting up rather than in
// the middle of a task. The frame stays in memory and is dropped: nothing reaches a model, the disk or
// Deepfall.app. DSH has no capture outside a model's program, so this uses the native channel behind
// CuaAccess's own permission calls, and answers false when that is not there.
export type Control = (method: string, params: Record<string, unknown>) => Promise<unknown>
type App = { pid?: unknown, name?: unknown, bundleId?: unknown }
type Win = { windowId?: unknown, isOnScreen?: unknown, layer?: unknown, bounds?: { width?: unknown, height?: unknown } }

export function nativeControl(access: unknown): Control | undefined {
  const control = (access as { control?: unknown } | undefined)?.control
  return typeof control === 'function' ? control as Control : undefined
}

// System Settings, where the switch was just turned on, then Finder, before any other app.
const neutral = ['com.apple.systempreferences', 'com.apple.finder']

// Only the first usable window is captured: one system question at most, never a round of them.
export async function probeFrame(control: Control, skip: (app: { name?: string, id?: string }) => boolean): Promise<boolean> {
  const apps = await control('listApps', {})
  if (!Array.isArray(apps)) return false
  const str = (v: unknown) => typeof v === 'string' ? v : undefined
  const rank = (a: App) => neutral.indexOf(str(a.bundleId) ?? '') >>> 0
  const candidates = (apps as App[]).filter(a => typeof a?.pid === 'number' && !skip({ name: str(a.name), id: str(a.bundleId) }))
    .sort((x, y) => rank(x) - rank(y))
  for (const app of candidates.slice(0, 4)) {
    let appHandle: string | undefined, win: Win | undefined
    try {
      appHandle = str((await control('getApp', { selector: String(app.pid) }) as { appHandle?: unknown } | undefined)?.appHandle)
      const windows = appHandle ? await control('listWindows', { appHandle }) : undefined
      const size = (n: unknown) => typeof n === 'number' && n >= 40
      win = Array.isArray(windows) ? (windows as Win[]).find(w => typeof w?.windowId === 'string' && w.isOnScreen === true && !w.layer
        && size(w.bounds?.width) && size(w.bounds?.height)) : undefined
    } catch { continue }
    if (!appHandle || !win) continue
    try {
      const shot = await control('screenshot', { appHandle, windowId: win.windowId })
      return typeof (shot as { data?: unknown } | undefined)?.data === 'string'
    } catch { return false }
  }
  return false
}
