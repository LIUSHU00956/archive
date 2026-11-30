# 品牌资产（logo / 图标）

源文件在 `design/source/`：

```
design/source/
  Archive-07-山峰图标.svg      山峰，1024×1024 画布，内容实际 818×347
  Archive-04-横排版.svg        山 + Archive 横排，1500×1000 画布
```

（更早一版是放在 `~/Doubao/chats/.../Archive-Logo/` 里的，脚本仍兼容那个位置；
仓库内的优先，换机器不用再找设计目录。）

这些 SVG 都是**单条 path**（手绘描边被矢量化后的轮廓），所以不能靠改结构拆分山形和字，
只能算内容边界再裁 viewBox。

## 重新生成

```bash
python3 ops/brand/build.py
```

产物直接写进 `app/public/`，构建时原样拷贝：

| 文件 | 用途 |
|---|---|
| `favicon.svg` | 现代浏览器首选，直接用设计稿山峰路径缩进正方形画布；内置 `prefers-color-scheme` 深色反白 |
| `favicon.ico` (16/32/48) | 旧浏览器兜底，PNG 条目手写 ICO 头，不依赖 ImageMagick |
| `favicon-16/32/48.png` | 分尺寸兜底（ICO 之外的显式声明） |
| `apple-touch-icon.png` 180 | iOS 主屏，米白 `#fafafa` 不透明底 |
| `icon-192.png` / `icon-512.png` | Android / PWA |
| `icon-maskable-512.png` | Android 自适应图标，内容收到 62% 落在安全圈内 |
| `brand/lockup.svg` | 横版 logo（深色墨），侧栏与登录页 |
| `brand/lockup-light.svg` | 同上的反白版，深色主题用 |
| `brand/mark.svg` | 只要山峰（备用） |

### 标签页图标：素材原样缩小（2026-11 改回来）

中途按用户要求留空过一阵（`<link rel="icon" href="data:," />`）。现在用户要求
「把提供的 SVG 素材缩小展示」，所以改为 `FAVICON_STYLE = "artwork"`：

- 直接用 `Archive-07-山峰图标.svg` 的单条 path，**不裁切、不重绘**
- 整条山脉（818×347）等比塞进正方形画布，宽度占 `FAVICON_RATIO = 0.90`，四周留白
- 沿同一路径加 `FAVICON_STROKE = 6` 同色描边（画布约 909 单位，合 0.66%）。原稿线很细，
  16px 下不加这层就是一层灰雾；加上之后大尺寸看不出差别，32px 却能看清山形
- 深色标签页靠 SVG 里的 `prefers-color-scheme` 把 fill/stroke 换成 `#f3f3f5`；
  ICO/PNG 兜底文件只有墨色，深色下会看不清（能接受，现代浏览器都优先吃 SVG）

要调整的三个旋钮，都在 `build.py` 顶部：

| 变量 | 作用 |
|---|---|
| `FAVICON_RATIO` | 山峰占画布宽度的比例，改小 = 图标更「缩」、留白更多 |
| `FAVICON_STROKE` | 加粗量，`0` 是完全原样；太大（>14）排线会粘连成黑块 |
| `FAVICON_PLATE` | 填 `PAPER` 会给图标加浅色圆角底衬（深色标签页最稳，但就不是纯线条了） |

改完重跑 `python3 ops/brand/build.py`，再 `npx vite build` + `wrangler pages deploy`。
`index.html` 里的三行 link 顺序不要动：`favicon.svg` 在前，`favicon.ico` 兜底。

## 两个关键决定

**1. 图标曾经走过「线条山」方案，现在回到原素材 + 微描边。**

原作是手绘细线 + 内部排线。三种小尺寸方案都实测过：

- 原样缩到 16px：线条消失，只剩一堆灰点和毛刺（浏览器标签里就是一团脏斑）
- 给同一路径加 `stroke-width` 让线条膨胀：排线互相粘连，冒出游离的黑块和黑点，
  48px 就能看出"糊"
- 改成实心剪影：16px 是干净的，但整块黑在标签页里太沉，和界面上那幅手绘线稿
  完全是两个东西（用户否掉了这一版）

中间那版是**提取轮廓再描边**（逐列取山脊点 → 压成 20 点折线 → 补山脚线闭合 →
`fill:none` + `stroke-width:90`）。它在 16px 下确实干净，但用户觉得太重、太"黑"，
所以现在退回到原素材本身，只用 6 单位的描边托一下，牺牲一点清晰度换回原稿的手感。

那条老路径没删，`build.py` 里把 `FAVICON_STYLE` 切回 `"outline"` 就能复现。

- 线稿只留在界面里：侧栏和登录页的横版 `lockup.svg`

**2. UI 里不要用 CSS mask 上色。**
`mask` 的默认 `mask-mode: match-source` 在部分内核里按**亮度**算 alpha，
深灰 `#2E2D2B` 的亮度接近 0，等于把 logo 整个遮掉；必须换成纯白图才不会踩。
改用两个 `<img>`（深/浅各一张）+ CSS 切换，行为确定，也省掉这个不确定性。

## 改了源文件之后

`build.py` 顶部的 `PEAK_VB` / `PEAK_CROP` 是从渲染结果扫描透明通道量出来的边界，
换了设计稿要重新量一次，否则裁切会偏。`SIL_BASE`（山脚平底线）也要跟着重看：
它决定剪影的"山体"到哪儿为止，原作底部那些短横线是地面装饰，不该算进山体。
