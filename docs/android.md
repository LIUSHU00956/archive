# 安卓 App（APK）

同一份前端代码用 Capacitor 6 套进原生壳，产物在 `release/Archive-1.0.2.apk`。

## 关键参数

| 项 | 值 |
|---|---|
| 包名 | `cn.shuive.archive` |
| 应用名 | Archive |
| versionName / versionCode | 1.0.4 / 5 |
| minSdk / targetSdk / compileSdk | 22 / 34 / 34 |
| 签名 | `app/android/archive-release.jks`（别名 `archive`） |
| 体积 | 约 3.1 MB |

## 为什么是 Capacitor 6 而不是 7/8

本机只有 **JDK 17**，没有 Android Studio。Capacitor 7/8 的安卓模板把
`sourceCompatibility` 提到 Java 21，JDK 17 编不过；6.2.4 的模板正好是
Java 17 + AGP 8.2 + compileSdk 34，和现有环境完全对得上。

## 重新打包

```bash
bash ops/android/build.sh
```

脚本做四件事：`npm run build` → `cap sync android` → `gradlew assembleRelease`
→ 拷到 `release/Archive-<version>.apk` 并打印签名证书。

前提：

1. `app/.env.local` 里有 `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`
   （打进 APK 的 anon key 本来就是公开的，安全性靠 RLS）
2. `app/android/keystore.properties` 存在（`storeFile` / `storePassword` / `keyAlias` / `keyPassword`）
3. `ANDROID_HOME` 指向 SDK（默认 `~/Library/Android/sdk`），platform 34 已安装

## 签名（重要）

`app/android/archive-release.jks` + `keystore.properties` **不进版本库**，但必须单独备份：
换一个签名再打包，手机上不能覆盖安装，只能先卸载（本地数据一起没了）。

```bash
# 备份到自己的密码管理器 / 网盘
cp app/android/archive-release.jks ~/Documents/
cp app/android/keystore.properties ~/Documents/
```

## 装了以后的行为

- 前端资源全部打进 APK（不依赖线上站点），断网也能开，数据要联网
- 登录走 Supabase 邮箱密码，和网页版同一个账号、同一份数据
- 物理返回键 = 网页的「上一层」：详情 → 列表 → 首页，首页再按才退出 App
  （`src/lib/native.ts` 里读 `history.state.depth`）
- 状态栏跟着深浅主题换色；启动图是米白底 + 山峰
- 已知差异：`/api/ai/parse`、`/api/meta` 这两个接口只在 vite dev 里存在，线上和 APK 里都调不通（网页版同样如此）

## 图标 / 启动图怎么来的

`python3 ops/brand/android.py`：把 `app/public/brand/mark.svg` 用无头 Chrome 光栅化，
按密度生成 `mipmap-*/ic_launcher{,_round,_foreground}.png` 和 `drawable*/*splash.png`。

自适应图标的前景是 **PNG**（`mipmap-*/ic_launcher_foreground.png`，108dp×密度），
`mipmap-anydpi-v26/ic_launcher*.xml` 里 `<foreground>` 指向 `@mipmap/ic_launcher_foreground`，
`<background>` 是纯色 `@color/ic_launcher_background`（#FAFAFA）。

**为什么不用 VectorDrawable**：1.0.2 试过矢量前景 + Android 13 的 `<monochrome>` 单色层，
真机上装出来是「白底 + 几乎看不见的淡山」。同一份 path 在浏览器里光栅化完全正常，
说明差异出在设备侧（国产 ROM 的主题图标会读 monochrome，而我们的单色层是纯白，
压在 #FAFAFA 底上等于消失）。PNG 前景没有解释器差异，launcher 拿到什么画什么。
要恢复主题图标的话，单色层必须用深色（系统会按主题染色，不要用白）。

**真正的元凶（1.0.3 修的）**：`res/drawable-v24/ic_launcher_foreground.xml` 是 Capacitor
模板自带的默认前景（一块白色三角/反光）。`drawable-v24` 的限定符比 `drawable` 高，
在 Android 24+ 上会**静默盖掉**同名的 `drawable/ic_launcher_foreground.xml` ——
所以真机画的一直是模板那张图，我们生成的矢量根本没被用到。
`ops/brand/android.py` 现在每次跑都会主动删掉这几个模板残留
（`drawable-v24/ic_launcher_foreground.xml`、`drawable/ic_launcher_background.xml` 等）。
重新生成过资源后**务必 `./gradlew :app:clean`**，否则 `merged_res` / `processed_res`
里的旧 flat 会让 APK 继续带着删除前的资源，表现为「改了没生效」。

**安全区**：108dp 画布，真正露出的只有中间 72dp。素材是 2.36:1 的长条，
所以宽度取 `RATIO_FG = 0.56`（60dp）才落进 66dp 安全圈。之前是 0.62，
裁到可见区后占 93%，看起来就是「山尖顶出圆角、两边被削」。
`RATIO_LEGACY` / `RATIO_ROUND` / `RATIO_SPLASH` 同理，都在文件头。
想让山更「满」，把 `ART` 这个窗口收窄（如 700 宽），但别低于 620，否则又顶边。

线条粗细由 `STROKE` 控制（818 坐标系里的单位）。原稿是**一笔手绘轮廓线**，线本身
约 5 单位粗：`0` = 完全原样（最忠实，48dp 下偏淡）；`3` = 只加约 60% 线宽，48dp 能看清
又不失手绘感（当前值）；`10` 起 48dp 下断成点；`18` 会把山顶那几笔排线粘成一团黑，
看着完全不是原图了——这是 1.0.3 的错，别再用。

没用 `@capacitor/assets`——它依赖 sharp，本机没有预编译二进制，node-gyp 编译失败。

## 目录约定

```
app/android/                     Capacitor 生成的安卓工程（可以进版本库）
app/android/local.properties     sdk.dir，机器相关，已忽略
app/capacitor.config.ts          appId / webDir / 状态栏 / 启动屏配置
app/src/lib/native.ts            返回键 + 状态栏的原生适配（网页端空跑）
ops/brand/android.py             图标与启动图生成
ops/android/build.sh             一键出包
release/                         APK 产物
```
