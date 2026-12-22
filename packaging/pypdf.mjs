// npm pack's prepack on Mac and Windows: pypdf 7.4.2 (pure Python, BSD-3-Clause) beside dfoffice.py, so DSH_OFFICE_LIB
// imports it with no install. The wheel comes from PyPI or a mirror of it, checked against PyPI's SHA-256, cached in
// node_modules; .gitignore keeps the unpacked copy out of git, and its dist-info carries the license.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
const sha = '50c057d2928b337757944aff50d9da4f72666381f9f94f3684f490f1380bd3f7', cache = 'node_modules/.cache/deepfall-build'
const whl = `${cache}/pypdf-7.4.2-py3-none-any.whl`, at = 'packages/22/9e/d1dfa9f3fe72390050fff365c34137aab93f9d46771046fdd33ba0281ada/'
const ok = () => existsSync(whl) && createHash('sha256').update(readFileSync(whl)).digest('hex') === sha
for (const s of ['https://files.pythonhosted.org/', 'https://pypi.tuna.tsinghua.edu.cn/', 'https://mirrors.ustc.edu.cn/pypi/']) {
  if (ok()) break
  try { const r = await fetch(s + at + whl.split('/').pop(), { signal: AbortSignal.timeout(60_000) }); if (r.ok) mkdirSync(cache, { recursive: true }), writeFileSync(whl, Buffer.from(await r.arrayBuffer())) } catch {}
}
if (!ok()) throw Error('pypdf 7.4.2 没下载下来或摘要不符，官方源和国内镜像都没成功。')
for (const d of ['src/pypdf', 'src/pypdf-7.4.2.dist-info']) rmSync(d, { recursive: true, force: true })
execFileSync(process.platform === 'win32' ? `${process.env.SystemRoot}\\System32\\tar.exe` : 'tar', ['-xf', whl, '-C', 'src'])
