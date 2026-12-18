#!/bin/sh
# Builds the small download: Deepfall.app (dual-architecture panel with the
# onboarding, install.sh, the plugin package and its SHA256SUMS) plus an
# Applications link, in Deepfall-<version>.dmg. The onboarding installs the
# rest on first open with the same install.sh the terminal route uses.
#   sh packaging/build-dmg.sh [--out <dir>] [--notarize-profile <profile>]
# DEEPFALL_SIGN_IDENTITY picks the certificate; without it the first
# "Developer ID Application" identity in the keychain is used, else an ad-hoc
# signature that other Macs block. The notary profile is a keychain item made
# once with `xcrun notarytool store-credentials`; no credential is read here.
set -eu
cd "$(dirname "$0")/.."
out=dist; profile=""
while [ $# -gt 0 ]; do
  case "$1" in
  --out) out="${2:?}"; shift 2 ;;
  --notarize-profile) profile="${2:?}"; shift 2 ;;
  *) echo "用法：build-dmg.sh [--out <目录>] [--notarize-profile <档案名>]" >&2; exit 2 ;;
  esac
done
fail() { echo "打包中止：$*" >&2; exit 1; }
version=$(node -p 'require("./package.json").version')
id="${DEEPFALL_SIGN_IDENTITY:-$(security find-identity -v -p codesigning | awk '/"Developer ID Application: / { print $2; exit }')}"
if [ -n "$id" ]; then export DEEPFALL_SIGN_IDENTITY="$id"
else unset DEEPFALL_SIGN_IDENTITY; echo "没有找到 Developer ID Application 证书，改用临时签名：别的 Mac 上会被系统拦截。" >&2
fi
[ -z "$profile" ] || [ -n "$id" ] || fail "公证需要 Developer ID 签名。"

# The plugin package carries the panel as lib/panel-bundle, with no .app suffix
# so Spotlight and Launchpad list only the installed Deepfall.app; it is signed
# with the same identity as the app in the dmg, so the microphone grant belongs to one app.
npm run build --silent
stage=$(mktemp -d); trap 'rm -rf "$stage"' EXIT
app="$stage/Deepfall.app"; res="$app/Contents/Resources"
codesign --verify --deep --strict lib/panel-bundle || fail "面板签名校验不通过。"
ditto lib/panel-bundle "$app"
[ -f "$res/AppIcon.icns" ] || fail "应用图标缺失。"
npm pack --silent --pack-destination "$res" >/dev/null
cp packaging/install.sh "$res/"
(cd "$res" && shasum -a 256 dsh-flash-control-*.tgz >SHA256SUMS)
if [ -n "$id" ]; then
  codesign --force --options runtime --timestamp --entitlements native/Deepfall.entitlements --sign "$id" "$app"
else
  codesign --force --sign - "$app"
fi
codesign --verify --deep --strict "$app" || fail "应用签名校验不通过。"
ln -s /Applications "$stage/Applications"

mkdir -p "$out"; dmg="$out/Deepfall-$version.dmg"; rm -f "$dmg"
hdiutil create -quiet -volname Deepfall -srcfolder "$stage" -fs HFS+ -format ULMO -ov "$dmg"
[ -z "$id" ] || codesign --force --timestamp --sign "$id" "$dmg"
hdiutil verify -quiet "$dmg" || fail "dmg 校验不通过。"

if [ -n "$profile" ]; then
  echo "提交苹果公证（通常 1～3 分钟）…"
  result=$(xcrun notarytool submit "$dmg" --keychain-profile "$profile" --wait --output-format json) || fail "公证提交失败：$result"
  echo "$result" | grep -q '"status":"Accepted"' ||
    fail "公证没有通过：${result}（用 xcrun notarytool log <编号> --keychain-profile $profile 查看原因）"
  xcrun stapler staple "$dmg"
  spctl -a -vv -t open --context context:primary-signature "$dmg"
elif [ -n "$id" ]; then
  team=$(codesign -dv "$app" 2>&1 | sed -n 's/^TeamIdentifier=//p')
  echo "未公证：别的 Mac 首次打开会被拦。公证凭据只需在本机存一次："
  echo "  xcrun notarytool store-credentials deepfall --apple-id <Apple ID> --team-id $team"
  echo "然后运行：sh packaging/build-dmg.sh --notarize-profile deepfall"
fi
echo "已生成 ${dmg}（$(stat -f %z "$dmg") 字节）"
shasum -a 256 "$dmg"
