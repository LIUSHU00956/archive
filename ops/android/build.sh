#!/usr/bin/env bash
# 一条命令出 APK：前端构建 → 同步进安卓工程 → 打 release 包 → 拷到 release/
#
# 前置：JDK 17、Android SDK（platform 34 + build-tools 34）、app/android/keystore.properties
# 用法：bash ops/android/build.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"

cd "$ROOT/app"
[ -f .env.local ] || { echo "缺 app/.env.local（Supabase 地址和 anon key）" >&2; exit 1; }
[ -f android/keystore.properties ] || { echo "缺 app/android/keystore.properties（签名信息）" >&2; exit 1; }

VERSION="$(grep -oE 'versionName "[0-9.]+"' android/app/build.gradle | head -1 | grep -oE '[0-9.]+')"

echo "▸ 构建前端"
npm run build

echo "▸ 同步到 android/"
npx cap sync android

echo "▸ 打包 release (versionName=$VERSION)"
cd android
./gradlew assembleRelease

mkdir -p "$ROOT/release"
OUT="$ROOT/release/Archive-$VERSION.apk"
cp app/build/outputs/apk/release/app-release.apk "$OUT"

echo "▸ 产物：$OUT"
ls -lh "$OUT"
"$ANDROID_HOME/build-tools/34.0.0/apksigner" verify --print-certs "$OUT" | head -3
