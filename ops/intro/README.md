# 产品介绍图（1080×1440）

三张一套，用于对外介绍产品：`design/intro/` 里是对应成品。

| 文件 | 内容 | 成品 |
|---|---|---|
| `p-all.html` | 总览：桌面 + 手机两张实拍并置，六个卖点（AI 拆解 / 热点直取领衔） | `01-overview.png` |
| `p-web.html` | 网页版：三栏结构 + 三处标注 + 七个卖点 | `02-web.png` |
| `p-app.html` | 安卓版：三部手机扇形排开，六个卖点 | `03-android.png` |
| — | 三张竖排拼成的长图（1080×4320） | `04-long.png`（2x 母版 `04-long@2x.png`） |

标题下不放 kicker 小字（用户明确要求去掉），正文直接从大标题开始。

版式统一走 `theme.css`：纸色 `#f5f4f0`、墨色 `#1a1a17`、`1px` 发丝线、四角十字标记、宋体大标题 + 等宽小标签。
所有文字都是 HTML 文本（不是图片），改文案直接改 HTML 再渲染即可。

## 重新生成

界面截图不是手画的，是从真实页面抓的（数据用 `shoot.mjs` 里的 mock 注入 localStorage，不碰线上库）：

```bash
# 1) 起一个本地预览（首次要先 npm run build）
cd app && npx vite preview --port 4173

# 2) 抓界面图 → ops/intro/shots/
node ops/intro/shoot.mjs

# 3) 排版渲染 → 直接写出成品
node ops/intro/render.mjs "file://$PWD/ops/intro/p-all.html" design/intro/01-overview.png
node ops/intro/render.mjs "file://$PWD/ops/intro/p-web.html" design/intro/02-web.png
node ops/intro/render.mjs "file://$PWD/ops/intro/p-app.html" design/intro/03-android.png

# 4) 拼长图（三张竖排；顺手擦掉接缝处重复的四角十字）
python3 - <<'PY'
from PIL import Image, ImageDraw
ims = [Image.open(f"design/intro/0{i}-{'overview' if i==1 else 'web' if i==2 else 'android'}.png").convert("RGB") for i in (1,2,3)]
w, h = ims[0].size
long = Image.new("RGB", (w, h*3), (245,244,240))
for i, im in enumerate(ims): long.paste(im, (0, i*h))
d = ImageDraw.Draw(long)
for seam in (h, 2*h):
    for cy in (seam-63, seam+63):
        for cx in (63, w-63): d.rectangle((cx-30, cy-30, cx+30, cy+30), fill=(245,244,240))
long.save("design/intro/04-long@2x.png", optimize=True)
long.resize((1080, h*3//2), Image.LANCZOS).save("design/intro/04-long.png", optimize=True)
PY
```

`render.mjs` 用 CDP 固定视口 1080×1440、`deviceScaleFactor=2`（导出 2160×2880），
不用 Chrome 的 `--window-size`——那个在小尺寸下会截出整张透明图。

## 改版时的几个开关

- **文案**：每个 `p-*.html` 顶部 `h1` / `.lede` / `.feat` 都是纯文本，改完直接重渲染
- **标题字号**：`.page h1` 默认 74px，`p-web` / `p-app` 里覆盖成 68px（标题短、留白更多）
- **手机与浏览器的关系**：`p-all.html` 里 `.stage .browser` 定宽、`.phone` 绝对定位在右下；
  改宽度会同时影响遮挡关系，改完用 `node measure.mjs <url>` 看各块 `top/bottom` 有没有越界
- **换真实截图**：`shoot.mjs` 里的 `items` 是 mock 数据，正式发版后想用真实内容，
  把 `archive.items.cache.v1` 换成导出的 JSON 即可

## 注意

- 截图中的人名、邮箱、分类都是虚构的示例数据
- 页脚写的版本号（1.0.4 / 3.3 MB / Android 5.1+）发新版后要同步改
