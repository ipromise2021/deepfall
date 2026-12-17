#!/bin/sh
# Deepfall one-step installer for macOS; no administrator rights needed.
#   curl -fsSL <release>/install.sh | sh                 the latest release
#   DEEPFALL_VERSION=x.y.z sh install.sh                  one release
#   sh install.sh --tgz <dsh-flash-control-x.y.z.tgz>     a local package (checked
#                                                         against a SHA256SUMS beside it, if any)
# DEEPFALL_KEYCHAIN_SERVICE, when set, names the keychain item holding the model
# key; only the name is stored, the key is read by the host at start.
# Wrapped in a function so `curl | sh` reads the whole script before running it.
main() {
set -eu
repo="${DEEPFALL_REPO:-https://github.com/kingcharleslzy-ai/deepfall}"
root="$HOME/Library/Application Support/Deepfall"
export DEEPFALL_HOME="${DEEPFALL_HOME:-$root/home}" DEEPFALL_HOST="${DEEPFALL_HOST:-$root/host}"
apps="${DEEPFALL_APPS_DIR:-$HOME/Applications}"
tgz=""
while [ $# -gt 0 ]; do
  case "$1" in
  --tgz) tgz="${2:?}"; shift 2 ;;
  --version) DEEPFALL_VERSION="${2:?}"; shift 2 ;;
  *) echo "用法：install.sh [--version x.y.z | --tgz <安装包>]" >&2; exit 2 ;;
  esac
done
fail() { echo "安装中止：$*" >&2; exit 1; }

# 1. macOS 15.4+ and a Node that package.json's engines accept.
[ "$(uname -s)" = Darwin ] || fail "Deepfall 只支持 macOS。"
os=$(sw_vers -productVersion); major=${os%%.*}; minor=${os#*.}; minor=${minor%%.*}
[ "$major" -gt 15 ] || { [ "$major" -eq 15 ] && [ "$minor" -ge 4 ]; } || fail "需要 macOS 15.4 或更新版本（当前 ${os}）。"
node=""
for n in "${DEEPFALL_NODE_DIR:+$DEEPFALL_NODE_DIR/node}" "$(command -v node || true)" \
         /opt/homebrew/opt/node@26/bin/node /usr/local/opt/node@26/bin/node; do
  [ -n "$n" ] && [ -x "$n" ] && "$n" -e 'const [a,b,c]=process.versions.node.split(".").map(Number)
    process.exit(a===24&&(b>22||b===22&&c>=3)||a>26||a===26&&(b>13||b===13&&c>=1)?0:1)' && { node="$n"; break; }
done
[ -n "$node" ] || fail "需要 Node 26.13.1 或更新（或 24.22.3 以上的 24.x）。可运行：brew install node@26"
export DEEPFALL_NODE_DIR="$(dirname "$node")" PATH="$(dirname "$node"):$DEEPFALL_HOST/node_modules/.bin:$PATH"

# 2. The package, checked against the release's SHA256SUMS. Kept: the profile installs from it.
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
if [ -z "$tgz" ]; then
  if [ -n "${DEEPFALL_VERSION:-}" ]; then url="$repo/releases/download/v$DEEPFALL_VERSION"; else url="$repo/releases/latest/download"; fi
  echo "下载 Deepfall 安装包…"
  curl -fsSL "$url/SHA256SUMS" -o "$work/SHA256SUMS" || fail "下载校验文件失败：$url/SHA256SUMS"
  name=$(awk '$2 ~ /^dsh-flash-control-.*\.tgz$/ { print $2; exit }' "$work/SHA256SUMS")
  [ -n "$name" ] || fail "校验文件里没有安装包。"
  curl -fsSL "$url/$name" -o "$work/$name" || fail "下载安装包失败：$url/$name"
  tgz="$work/$name"
else
  [ -f "$tgz" ] || fail "找不到安装包：$tgz"
  tgz="$(cd "$(dirname "$tgz")" && pwd -P)/$(basename "$tgz")"; name=$(basename "$tgz")
  [ -f "$(dirname "$tgz")/SHA256SUMS" ] && cp "$(dirname "$tgz")/SHA256SUMS" "$work/" && cp "$tgz" "$work/"
fi
if [ -f "$work/SHA256SUMS" ]; then
  (cd "$work" && awk -v n="$name" '$2 == n' SHA256SUMS | shasum -a 256 -c -) || fail "安装包校验不通过，已停止。"
fi
mkdir -p "$DEEPFALL_HOME/packages"
cp "$tgz" "$DEEPFALL_HOME/packages/$name"; tgz="$DEEPFALL_HOME/packages/$name"

# 3. The DSH host at the exact version the package names, with the pnpm `dsh plugin` drives.
tar -xzf "$tgz" -C "$work" package/package.json
dsh=$(node -p 'require(process.argv[1]).engines.dsh' "$work/package/package.json")
echo "安装 DSH 宿主 ${dsh}…"
npm install --silent --no-fund --no-audit --prefix "$DEEPFALL_HOST" "@deepseek-ai/dsh@$dsh" pnpm@11.25.0 </dev/null
echo "安装 Deepfall 插件…"
DSH_HOME="$DEEPFALL_HOME" dsh plugin --profile deepfall add "$tgz" </dev/null
pkg="$DEEPFALL_HOME/profiles/deepfall/node_modules/dsh-flash-control"
[ -x "$pkg/bin/deepfall" ] || fail "插件没有装好：$pkg"

# 4. Deepfall.app for Finder and Spotlight, then the login item, which starts the host.
mkdir -p "$apps"
rm -rf "$apps/Deepfall.app"
ditto "$pkg/lib/Deepfall.app" "$apps/Deepfall.app"
"$pkg/bin/deepfall" stop >/dev/null
i=0; while "$pkg/bin/deepfall" status | grep -q '^宿主：运行中' && [ $i -lt 20 ]; do sleep 0.5; i=$((i + 1)); done
"$pkg/bin/deepfall" install
"$pkg/bin/deepfall" start
echo "安装完成。也可以双击“应用程序”里的 Deepfall 呼出小窗；首次使用请在小窗菜单点“检查系统授权”。"
}
main "$@"
