# Archive（shuive）

一个只给自己用的「收藏夹」：贴链接 / 贴文本 / 粘贴整页 HTML，自动拆成标题、正文、标签存起来，
网页版和安卓 App 共用同一套 Supabase 数据。

线上网页：`shuive.pages.dev`（Cloudflare Pages，生产分支 `production`）

## 目录结构

| 路径 | 内容 |
|---|---|
| `app/` | 前端主体（Vite + React 19 + TS），`app/src` 是页面与组件 |
| `app/server/` | 解析、抓元信息、上传等需要在边缘跑的逻辑 |
| `app/android/` | Capacitor 6 安卓工程（`appId=cn.shuive.archive`） |
| `ops/brand/` | 图标 / 启动图生成管线（Python + Chrome headless 截图） |
| `ops/android/` | 一条命令出 APK 的脚本 |
| `ops/hub/` | Cloudflare Worker（备份中转） |
| `design/` | 原型稿与设计源文件 `design/source/` |
| `docs/` | 建库 SQL、安卓打包说明、Supabase 初始化 |
| `release/` | 打好的 APK，按版本号留档 |

## 网页版

```bash
cd app
npm install          # 首次
npm run dev          # http://localhost:5173
npm run build        # 产物在 app/dist
```

部署（需要 Cloudflare 的 API Token，放环境变量 `CLOUDFLARE_API_TOKEN`）：

```bash
cd app
npx wrangler pages deploy dist --project-name=shuive --branch=production --commit-dirty=true
```

> 分支必须是 `production`，否则部署到预览环境，线上不会有变化。

## 安卓 App

```bash
bash ops/android/build.sh     # 前端构建 → cap sync → gradle assembleRelease → 拷到 release/
```

前置：JDK 17、Android SDK（platform 34 / build-tools 34）、`app/android/keystore.properties`。

发新版要同时改 `app/android/app/build.gradle` 里的 `versionName`（如 `1.0.5`）和 `versionCode`（每次 +1），
否则装不上旧版本之上。细节见 `docs/android.md`。

## 换设备 / 新克隆之后

仓库里**故意没有**下面三个文件（要么是密钥、要么是本机路径），拉下来后手动补：

| 要补的文件 | 从哪来 |
|---|---|
| `app/.env.local` | `VITE_SUPABASE_URL`、`VITE_SUPABASE_ANON_KEY`、`SILICONFLOW_API_KEY` 等 |
| `app/android/keystore.properties` | 签名口令四项（`storeFile` / `storePassword` / `keyAlias` / `keyPassword`） |
| `app/android/archive-release.jks` | 发布签名文件本体 |

`app/android/local.properties`（`sdk.dir`）由 Android Studio 或 `ops/android/build.sh` 自动处理，不用手写。

> ⚠️ **`.jks` 必须单独离线备份一份。** 换了签名，手机只能卸载重装才能更新，本地数据会一起清掉。

其余全部可重建：`node_modules` 用 `npm install`，`dist` / `android/app/build` 用构建命令，
`app/android/app/src/main/assets/public` 由 `npx cap sync` 生成。

## 图标改了怎么重出

```bash
python3 ops/brand/build.py      # 网页 favicon / PWA 图标 / 侧栏 logo
python3 ops/brand/android.py    # 安卓 mipmap 前景、圆角图标、启动图
```

源文件在 `design/source/`，两个脚本都会**直接覆盖** `app/public/` 与安卓 `res/` 下的同名产物，
改完记得重新构建。旋钮（线宽、占比、安全圈）见 `ops/brand/README.md`。
