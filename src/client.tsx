import type { Context } from '@deepseek-ai/cordis'
import type { ConnectionHandle } from '@deepseek-ai/dsh-client-connection/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import { installSettings } from './settings.tsx'

export const inject = ['slots', 'connection']
export function apply(ctx: Context) {
  installSettings(ctx, ctx.get('connection') as ConnectionHandle)
}
