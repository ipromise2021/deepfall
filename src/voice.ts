import { execFileSync } from 'node:child_process'
import { lstat, readFile, realpath, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-experimental-speech-to-text'
import { voiceDir, win } from './win.ts'

// Only the panel's own recordings: deepfall-voice-<uuid>.wav in the user's temp folder.
const recording = /^deepfall-voice-[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}\.wav$/i
// DSH's SpeechFailureCode, worded for the panel; host diagnostics and paths stay out.
const busy = '这会儿没听清，过一下再说一遍，或者直接打字。'
const failures: Record<string, string> = {
  'sign-in-required': '语音识别需要先登录 DeepSeek 或配置 API 密钥。',
  'api-key-invalid': 'DeepSeek API 密钥无效，请检查后再试。',
  'quota-exceeded': 'DeepSeek 账户余额不足，语音识别暂不可用。',
  'invalid-audio': '录音太长或格式不对（最长 120 秒），请再说一次。',
  'rate-limited': busy,
  'timeout': '语音识别超时，请检查网络后再试。',
  'service-unavailable': busy,
  'service-error': busy,
}
// The panel writes to the user's temp folder; the host's TMPDIR may be unset.
let folders: Promise<string[]> | undefined
const userTemp = () => { try { return execFileSync('/usr/bin/getconf', ['DARWIN_USER_TEMP_DIR'], { encoding: 'utf8' }).trim() } catch { return tmpdir() } }
// Windows: the one folder the panel and the host agree on, no getconf.
const temporary = () => folders ??= Promise.all((win ? [voiceDir()] : [tmpdir(), userTemp()]).map(path => realpath(path).catch(() => path)))

// Read the panel's recording, delete it whatever happens, and transcribe it with
// the provider DSH resolves. Text is final speech; an error is a sentence for the panel.
export async function hear(speech: Context['speechToText'] | undefined, path: string, signal: AbortSignal)
  : Promise<{ text: string } | { error: string }> {
  if (!recording.test(basename(path)) || !(await temporary()).includes(await realpath(dirname(path)).catch(() => ''))) {
    return { error: '录音文件无效，请再说一次。' }
  }
  let audio: Uint8Array
  try {
    const info = await lstat(path)
    if (!info.isFile() || info.size > 8 << 20) return { error: '录音太长或格式不对（最长 120 秒），请再说一次。' }
    audio = await readFile(path)
  } catch { return { error: '录音文件无效，请再说一次。' } }
  finally { await unlink(path).catch(() => {}) }
  if (!speech) return { error: '语音识别没有启用。' }
  try {
    const { text } = await speech.transcribe(speech.resolve({ audio }), signal)
    // Empty transcripts are normal during continuous listening. Acknowledge
    // the recording so the panel can advance its queue without submitting.
    return { text: text.trim() }
  } catch (error) {
    const code = (error as { name?: string, code?: string })?.name === 'SpeechTranscriptionError' ? (error as { code: string }).code : ''
    return { error: failures[code] ?? '语音识别没有完成，请再说一次。' }
  }
}
