#!/bin/sh
# Deepfall one-step installer for macOS; no administrator rights needed.
#   curl -fsSL <release>/install.sh | sh                 the latest release
#   DEEPFALL_VERSION=x.y.z sh install.sh                  one release
#   curl -fsSL <release>/install.sh | sh -s -- --setup-key    set or replace the private API key
#   sh install.sh --tgz <dsh-flash-control-x.y.z.tgz>     a local package (checked
#                                                         against a SHA256SUMS beside it, if any)
#   --from-app   run by Deepfall.app's onboarding: prints DEEPFALL_PROGRESS:<pct>:<step>
#                lines, installs this build's Deepfall.app only when no Applications folder
#                has it, and stops before the login item, which the onboarding writes
#                once the user has chosen an account.
# DEEPFALL_KEYCHAIN_SERVICE, when set, names the keychain item holding the model
# key; only the name is stored, the key is read by the host at start.
# Wrapped in a function so `curl | sh` reads the whole script before running it.
main() {
set -eu
repo="${DEEPFALL_REPO:-https://github.com/kingcharleslzy-ai/deepfall}"
root="$HOME/Library/Application Support/Deepfall"
# An upgrade keeps the login item's folders, unless this run names its own.
plist="${LAUNCH_AGENTS_DIR:-$HOME/Library/LaunchAgents}/app.deepfall.host.plist"
old() { plutil -extract "EnvironmentVariables.$1" raw -o - "$plist" 2>/dev/null || true; }
: "${DEEPFALL_HOME:=$(old DEEPFALL_HOME)}" "${DEEPFALL_HOST:=$(old DEEPFALL_HOST)}" "${DAILY_DSH_HOME:=$(old DAILY_DSH_HOME)}"
export DEEPFALL_HOME="${DEEPFALL_HOME:-$root/home}" DEEPFALL_HOST="${DEEPFALL_HOST:-$root/host}"
[ -z "$DAILY_DSH_HOME" ] || export DAILY_DSH_HOME
apps="${DEEPFALL_APPS_DIR:-$HOME/Applications}"
tgz=""
setup_key=no
from_app=no
while [ $# -gt 0 ]; do
  case "$1" in
  --tgz) tgz="${2:?}"; shift 2 ;;
  --version) DEEPFALL_VERSION="${2:?}"; shift 2 ;;
  --setup-key) setup_key=yes; shift ;;
  --from-app) from_app=yes; shift ;;
  *) echo "用法：install.sh [--version x.y.z | --tgz <安装包>] [--setup-key]" >&2; exit 2 ;;
  esac
done
fail() { echo "安装中止：$*" >&2; exit 1; }
progress() { [ "$from_app" = no ] || echo "DEEPFALL_PROGRESS:$1:$2"; }

progress 5 "检查系统"

# 1. macOS 15.4+ and a Node that package.json's engines accept.
[ "$(uname -s)" = Darwin ] || fail "Deepfall 只支持 macOS。"
os=$(sw_vers -productVersion); major=${os%%.*}; minor=${os#*.}; minor=${minor%%.*}
[ "$major" -gt 15 ] || { [ "$major" -eq 15 ] && [ "$minor" -ge 4 ]; } || fail "需要 macOS 15.4 或更新版本（当前 ${os}）。"
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
node=""
version=26.15.0
runtime="$root/node-v$version"
for n in "${DEEPFALL_NODE_DIR:+$DEEPFALL_NODE_DIR/node}" "$runtime/bin/node" "$(command -v node || true)" \
         /opt/homebrew/opt/node@26/bin/node /usr/local/opt/node@26/bin/node; do
  [ -n "$n" ] && [ -x "$n" ] && { [ -x "$(dirname "$n")/npm" ] || command -v npm >/dev/null; } &&
    "$n" -e 'const [a,b,c]=process.versions.node.split(".").map(Number)
    process.exit(a===24&&(b>22||b===22&&c>=3)||a>26||a===26&&(b>13||b===13&&c>=1)?0:1)' && { node="$n"; break; }
done
progress 10 "准备运行环境"
if [ -z "$node" ]; then
  # Node's published SHASUMS256.txt. Keep this private runtime off the user's PATH.
  case $(uname -m) in
    arm64) arch=arm64; sha=6de622de10ad1bd66a25d6d5d9cef09aafc9b9985a79e83dfa0d52f0c93be406 ;;
    x86_64) arch=x64; sha=4cb7bb2d4757f21159359588d340a77df31c6055af4948e0891de910474f7f06 ;;
    *) fail "不支持的 Mac 架构。" ;;
  esac
  echo "正在为 Deepfall 安装独立 Node.js ${version}（含 npm）…"
  curl -fsSL --connect-timeout 15 --retry 2 --speed-limit 1024 --speed-time 60 "https://nodejs.org/dist/v$version/node-v$version-darwin-$arch.tar.gz" -o "$work/node.tgz" ||
    fail "无法下载 Node.js，可从 nodejs.org 安装 Node.js $version 后重试。"
  (cd "$work" && echo "$sha  node.tgz" | shasum -a 256 -c -) || fail "Node.js 校验失败。"
  mkdir -p "$root" "$work/node"
  tar -xzf "$work/node.tgz" --strip-components 1 -C "$work/node"
  [ ! -e "$runtime" ] || fail "已有的运行时无法使用，请检查 $runtime。"
  mv "$work/node" "$runtime"
  node="$runtime/bin/node"
fi
export DEEPFALL_NODE_DIR="$(dirname "$node")" PATH="$(dirname "$node"):$PATH"

# 2. The package, checked against the release's SHA256SUMS. Kept: the profile installs from it.
progress 35 "校验 Deepfall 安装包"
if [ -z "$tgz" ]; then
  if [ -n "${DEEPFALL_VERSION:-}" ]; then url="$repo/releases/download/v$DEEPFALL_VERSION"; else url="$repo/releases/latest/download"; fi
  echo "下载 Deepfall 安装包…"
  curl -fsSL --connect-timeout 15 --retry 2 --speed-limit 1024 --speed-time 60 "$url/SHA256SUMS" -o "$work/SHA256SUMS" || fail "下载校验文件失败：$url/SHA256SUMS"
  name=$(awk '$2 ~ /^dsh-flash-control-.*\.tgz$/ { print $2; exit }' "$work/SHA256SUMS")
  [ -n "$name" ] || fail "校验文件里没有安装包。"
  curl -fsSL --connect-timeout 15 --retry 2 --speed-limit 1024 --speed-time 60 "$url/$name" -o "$work/$name" || fail "下载安装包失败：$url/$name"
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

# 3. A running host stops before its files change. Then the DSH host at the exact
# version the package names, with the pnpm `dsh plugin` drives; already there, it
# is kept, so an upgrade of the plugin alone needs no network.
pkg="$DEEPFALL_HOME/profiles/deepfall/node_modules/dsh-flash-control"
if [ -x "$pkg/bin/deepfall" ]; then
  "$pkg/bin/deepfall" stop >/dev/null || true
  i=0; while "$pkg/bin/deepfall" status | grep -q '^宿主：运行中' && [ $i -lt 20 ]; do sleep 0.5; i=$((i + 1)); done
  if "$pkg/bin/deepfall" status | grep -q '^宿主：运行中'; then fail "Deepfall 后台 10 秒内没有退出，插件没有替换；请先退出 Deepfall 再重试。"; fi
fi
tar -xzf "$tgz" -C "$work" package/package.json
dsh=$(node -p 'require(process.argv[1]).engines.dsh' "$work/package/package.json")
progress 45 "安装专属 DSH 后台"
if [ "$(node -p 'require(process.argv[1]).version' "$DEEPFALL_HOST/node_modules/@deepseek-ai/dsh/package.json" 2>/dev/null)" = "$dsh" ] &&
   [ -f "$DEEPFALL_HOST/node_modules/@deepseek-ai/dsh/lib/bin.js" ] && [ -x "$DEEPFALL_HOST/node_modules/.bin/dsh" ] && [ -x "$DEEPFALL_HOST/node_modules/.bin/pnpm" ]; then
  echo "DSH 宿主 ${dsh} 已安装，跳过下载。"
else
  echo "安装 DSH 宿主 ${dsh}…"
  npm install --loglevel=error --no-update-notifier --no-fund --no-audit --prefix "$DEEPFALL_HOST" "@deepseek-ai/dsh@$dsh" pnpm@11.25.0 </dev/null ||
    fail "后台组件没下载下来，请检查网络能否访问 npm 后重试。"
fi
echo "安装 Deepfall 插件…"
progress 80 "安装 Deepfall 插件"
# pnpm takes an installed copy of the same version as up to date even with files missing, so a
# reinstall of that version, or of a copy missing its version file, unpacks it afresh.
[ -f "$pkg/package.json" ] && [ "$(node -p 'require(process.argv[1]).version' "$pkg/package.json" 2>/dev/null)" != \
  "$(node -p 'require(process.argv[1]).version' "$work/package/package.json")" ] || rm -rf "$pkg"
PATH="$DEEPFALL_HOST/node_modules/.bin:$PATH" DSH_HOME="$DEEPFALL_HOME" \
  dsh plugin --profile deepfall add "$tgz" --config.update-notifier=false </dev/null || fail "Deepfall 插件没装上，请检查网络后重试。"
[ -x "$pkg/bin/deepfall" ] && [ -f "$pkg/lib/index.js" ] || fail "插件没有装好：$pkg"
# Run from inside the dmg's app: the window border animator it carries goes into the host.
case "$0" in */Contents/Resources/install.sh)
  "$pkg/bin/deepfall" animator "${0%/Contents/Resources/install.sh}" || echo "窗口蓝框动画没有装上，不影响操作电脑。" ;;
esac
if [ "$from_app" = yes ]; then
  # The host runs an installed Deepfall.app of this build, the one app the microphone grant goes to;
  # opened straight from the disk image, none is installed yet, so the plugin's own copy goes in.
  v=$(plutil -extract CFBundleVersion raw -o - "$pkg/lib/panel-bundle/Contents/Info.plist" 2>/dev/null) || v=""
  have() { [ "$(plutil -extract CFBundleVersion raw -o - "$1/Contents/Info.plist" 2>/dev/null)" = "$v" ]; }
  have /Applications/Deepfall.app || have "$apps/Deepfall.app" ||
    { mkdir -p "$apps" && rm -rf "$apps/Deepfall.app" && ditto "$pkg/lib/panel-bundle" "$apps/Deepfall.app"; }
  echo "DEEPFALL_NODE:$DEEPFALL_NODE_DIR"
  progress 100 "后台已就绪"
  return 0
fi

# 4. Preserve a previous choice on upgrades. Only the OS prompt sees the key.
if [ -z "${DEEPFALL_KEYCHAIN_SERVICE+x}" ] && [ "$(old DEEPFALL_HOME)" = "$DEEPFALL_HOME" ]; then
  DEEPFALL_KEYCHAIN_SERVICE=$(old DEEPFALL_KEYCHAIN_SERVICE)
fi
if [ "$setup_key" = no ] && [ -z "${DEEPFALL_KEYCHAIN_SERVICE:-}" ] && [ ! -s "${DAILY_DSH_HOME:-$HOME/.dsh}/.credentials.yaml" ]; then
  echo "未发现日常 DSH 凭据。可在 https://platform.deepseek.com/api_keys 获取 API Key，或以后重跑安装器并加 --setup-key。"
  if [ -t 1 ] && ( : </dev/tty ) 2>/dev/null; then
    printf '现在将 DeepSeek API Key 存入本机钥匙串？[y/N] ' >/dev/tty
    IFS= read -r answer </dev/tty || answer=
    case "$answer" in y|Y|yes|YES) setup_key=yes ;; esac
  fi
fi
if [ "$setup_key" = yes ]; then
  echo "请在钥匙串提示中输入 DeepSeek API Key，输入时不会显示字符。"
  DEEPFALL_KEYCHAIN_SERVICE=app.deepfall.api-key
  /usr/bin/security add-generic-password -U -a Deepfall -s "$DEEPFALL_KEYCHAIN_SERVICE" -w </dev/tty ||
    fail "未能保存密钥。请在终端重跑安装器并加 --setup-key。"
fi
export DEEPFALL_KEYCHAIN_SERVICE

# 5. Deepfall.app for Finder and Spotlight, then the login item, which starts the host.
mkdir -p "$apps"
rm -rf "$apps/Deepfall.app"
ditto "$pkg/lib/panel-bundle" "$apps/Deepfall.app"
codesign --verify --deep --strict "$apps/Deepfall.app" 2>/dev/null || fail "Deepfall.app 签名校验不通过：$apps/Deepfall.app"
"$pkg/bin/deepfall" install
"$pkg/bin/deepfall" start
echo "安装完成。也可以双击“应用程序”里的 Deepfall 呼出小窗；首次使用请在顶部菜单栏点“检查系统授权”。"
}
main "$@"
