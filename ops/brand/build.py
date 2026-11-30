#!/usr/bin/env python3
"""
从设计源文件生成网页/App 所需的全套品牌资产。

源文件（随仓库一起走，放在 design/source/）：
  Archive-07-山峰图标.svg   山峰图形（1024×1024 画布，实际内容 818×347）
  Archive-04-横排版.svg     山 + Archive 横排（1500×1000 画布，用于侧栏 logo）

为什么图标用「线条山」而不是页面里那幅手绘线稿（历史方案，现在默认不用）：
  原作是手绘细线 + 内部排线，缩到 16px 线条直接消失；把线稿加粗到能看见，
  排线又会粘连成脏斑（这两种都实测过，标签页里就是一坨）。所以那条路是：
  只取「每一列最上面的墨点」得到山脊折线，再补一条山脚线闭合成轮廓，用固定
  粗细描边（1000 画布上 90，折到 16px 约 1.4px）。

  后来用户要求「把提供的 SVG 素材缩小展示」，于是默认改成 FAVICON_STYLE =
  "artwork"：原样使用设计稿的山峰路径，整体等比缩进正方形画布（留白由
  FAVICON_RATIO 控制），深色模式靠 prefers-color-scheme 换反白墨。
  想要当年那条重描边路线就把 FAVICON_STYLE 切回 "outline"。

用法：
  python3 ops/brand/build.py
输出：
  app/public/favicon.svg|ico|-16/-32/-48.png
  app/public/apple-touch-icon.png
  app/public/icon-192.png icon-512.png icon-maskable-512.png
  app/public/brand/mark.svg  （横版山峰，UI 里用）
  app/public/brand/lockup.svg（横版山+Archive，登录页）
"""
import re
import pathlib
import subprocess
import struct

CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
ROOT = pathlib.Path(__file__).resolve().parents[2]

# 设计源文件优先用仓库内的 design/source/；老机器上还留着原始设计目录就兜底用它
_LOCAL_SRC = ROOT / "design/source"
_OPS_SRC = pathlib.Path("/Users/v_shulsliu/Doubao/chats/2026-11-26/new-chat/Archive-Logo")
SRC_DIR = _LOCAL_SRC if _LOCAL_SRC.is_dir() else _OPS_SRC

PUB = ROOT / "app/public"
BRAND = PUB / "brand"
TMP = pathlib.Path("/tmp/archive-brand-build")

INK = "#2E2D2B"
PAPER = (250, 250, 250)  # #fafafa 米白
LIGHT = "#f3f3f5"

# 源图里的紧边界（渲染后扫描透明通道得到）
PEAK_VB = (102, 338, 818, 347)   # 整条山脉
PEAK_CROP = (568, 338, 430)      # 主峰方形裁切：顶点 x=568、顶边 y=338、边长 430

# 剪影/轮廓参数（在 512px 的正方形裁切上量出来）
SIL_BASE = 340       # 山脚平底线（原作底部那些短横线是地面装饰，不参与）
SIL_PAD = 0.10       # 画布留白比例
SIL_THRESHOLD = 40   # alpha 阈值
# 轮廓线宽：1000 画布上 90 单位，缩到 16px 约 1.4px，32px 约 2.9px
OUTLINE_STROKE = 90

# --- 标签页图标 ---
# artwork：直接用设计稿山峰路径，整条等比缩进正方形画布（用户要求"素材缩小展示"）
# outline：旧方案，从线稿里重绘一条山脊轮廓线（线条重、更"黑"）
FAVICON_STYLE = "artwork"
FAVICON_RATIO = 0.90   # 山峰宽度占正方形画布的比例，越小越"缩"、四周留白越多
FAVICON_PLATE = None   # 想加浅底衬（深色标签页更稳）就填 PAPER
FAVICON_RADIUS = 0.22  # 底衬圆角，按边长比例
# 素材线细，缩小后 16px 只剩一层灰雾。沿同一路径加 6 单位同色描边（画布约 909，
# 合 0.66%），大尺寸看不见差别，16/32px 却能明显提神。0 = 完全原样
FAVICON_STROKE = 6


def read_path(name):
    s = (SRC_DIR / name).read_text()
    d = re.search(r'd="([^"]+)"', s).group(1)
    vb = tuple(float(v) for v in re.search(r'viewBox="([^"]+)"', s).group(1).split())
    return d, vb


def svg_peak(d, stroke_w, crop, dark_media=False):
    cx, top, side = crop
    pad = stroke_w / 2
    vb = f"{cx - side / 2 - pad:.2f} {top - 26 - pad:.2f} {side + stroke_w:.2f} {side + stroke_w:.2f}"
    stroke = (
        "" if stroke_w == 0
        else f' stroke="{INK}" stroke-width="{stroke_w}" stroke-linejoin="round" stroke-linecap="round"'
    )
    style = ""
    if dark_media:
        style = (
            "<style>@media (prefers-color-scheme: dark){"
            f"path{{fill:#f3f3f5;stroke:#f3f3f5}}}}</style>"
        )
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}">{style}'
        f'<path fill="{INK}" fill-rule="evenodd"{stroke} d="{d}"/></svg>'
    )


def svg_artwork(d, vb, ratio=FAVICON_RATIO, stroke=FAVICON_STROKE, dark_media=True):
    """原始素材直接缩放：整条山峰等比塞进正方形画布，留白由 ratio 控制。

    不裁切、不重绘，座标系只是把 818×347 的横条摆到正方形正中。
    stroke：沿原路径加的同色描边，只为了小尺寸下不被糊掉（0 = 完全原样）。
    dark_media：深色标签页靠 prefers-color-scheme 换成反白墨，否则深底上看不见。
    """
    x, y, w, h = vb
    side = w / ratio
    vx = x - (side - w) / 2
    vy = y + h / 2 - side / 2
    style = (
        f"<style>@media (prefers-color-scheme: dark){{path{{fill:{LIGHT};stroke:{LIGHT}}}}}</style>"
        if dark_media
        else ""
    )
    st = (
        ""
        if not stroke
        else f' stroke="{INK}" stroke-width="{stroke}" stroke-linejoin="round" stroke-linecap="round"'
    )
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vx:.2f} {vy:.2f} {side:.2f} {side:.2f}">'
        f'{style}<path fill="{INK}" fill-rule="evenodd"{st} d="{d}"/></svg>'
    )


def svg_range(d, stroke_w, width_ratio=1.0):
    """整条山脉：正方形画布（留白由调用方按 width_ratio 控制），不裁切任何山体"""
    x, y, w, h = PEAK_VB
    side = w / width_ratio
    pad = stroke_w / 2
    vx = x - (side - w) / 2 - pad
    vy = y + h / 2 - side / 2 - pad
    view = f"{vx:.2f} {vy:.2f} {side + stroke_w:.2f} {side + stroke_w:.2f}"
    stroke = (
        "" if stroke_w == 0
        else f' stroke="{INK}" stroke-width="{stroke_w}" stroke-linejoin="round" stroke-linecap="round"'
    )
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{view}"><path fill="{INK}" fill-rule="evenodd"{stroke} d="{d}"/></svg>'


def svg_flat(d, vb, stroke_w=0):
    x, y, w, h = vb
    pad = stroke_w / 2
    view = f"{x - pad:.2f} {y - pad:.2f} {w + stroke_w:.2f} {h + stroke_w:.2f}"
    stroke = (
        "" if stroke_w == 0
        else f' stroke="{INK}" stroke-width="{stroke_w}" stroke-linejoin="round" stroke-linecap="round"'
    )
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{view}"><path fill="{INK}" fill-rule="evenodd"{stroke} d="{d}"/></svg>'


def render(svg_text, name, width):
    """用无头 Chrome 把 SVG 光栅化成透明背景的 PNG（高度按比例）"""
    svg_file = TMP / f"{name}.svg"
    svg_file.write_text(svg_text)
    m = re.search(r'viewBox="([^"]+)"', svg_text).group(1).split()
    ratio = float(m[3]) / float(m[2])
    height = max(8, round(width * ratio))
    html = TMP / f"{name}.html"
    html.write_text(
        "<!doctype html><html><body style=\"margin:0;background:transparent\">"
        f'<img src="./{name}.svg" style="display:block;width:{width}px;height:{height}px">'
        "</body></html>"
    )
    out = TMP / f"{name}.png"
    if out.exists():
        out.unlink()
    subprocess.run(
        [
            CHROME, "--headless=new",
            # 本机已经开着一个 Chrome 时，不带这两个参数会报
            # "aperitif: Failed to initialize sandbox" 且静默不产出文件
            "--no-sandbox", f"--user-data-dir={TMP / 'chrome-profile'}",
            "--disable-gpu", "--hide-scrollbars",
            "--default-background-color=00000000", "--force-device-scale-factor=1",
            f"--window-size={width},{height}", f"--screenshot={out}", f"file://{html}",
        ],
        capture_output=True,
    )
    return out


def compose(src_png, size, bg=None, mark_ratio=1.0, radius=None):
    """缩放并（可选）铺底色。透明图上不做预乘，先缩放再合成"""
    from PIL import Image, ImageDraw

    im = Image.open(src_png).convert("RGBA")
    w = max(1, round(size * mark_ratio))
    h = max(1, round(im.height * w / im.width))
    im = im.resize((w, h), Image.BOX)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    if bg:
        if radius:
            ImageDraw.Draw(canvas).rounded_rectangle(
                (0, 0, size - 1, size - 1), radius=round(size * radius), fill=bg + (255,)
            )
        else:
            canvas.paste(bg + (255,), (0, 0, size, size))
    canvas.alpha_composite(im, ((size - w) // 2, (size - h) // 2))
    return canvas


def write_ico(pngs, dest):
    """手写 ICO：每个条目都直接塞 PNG（Vista+ 支持），省得装 ImageMagick"""
    import io

    blobs = []
    for p in pngs:
        b = io.BytesIO()
        p.save(b, format="PNG")
        blobs.append((p.width, p.height, b.getvalue()))
    header = struct.pack("<HHH", 0, 1, len(blobs))
    offset = 6 + 16 * len(blobs)
    entries, data = b"", b""
    for w, h, blob in blobs:
        entries += struct.pack(
            "<BBBBHHII", w % 256, h % 256, 0, 0, 1, 32, len(blob), offset
        )
        data += blob
        offset += len(blob)
    dest.write_bytes(header + entries + data)


def _ridge(png, base, smooth=5, eps=2.5):
    """从线稿 PNG 里取「每一列最上面的墨点」，得到山脊；断线处线性插值补齐"""
    from PIL import Image

    im = Image.open(png).convert("RGBA")
    w, h = im.size
    px = im.load()
    top = []
    for x in range(w):
        y_hit = None
        for y in range(h):
            if px[x, y][3] > SIL_THRESHOLD:
                y_hit = y
                break
        top.append(y_hit)

    valid = [i for i, v in enumerate(top) if v is not None]
    if not valid:
        raise SystemExit("图里没找到墨点，检查裁切范围")
    for x in range(w):
        if top[x] is not None:
            continue
        left = max([i for i in valid if i < x], default=None)
        right = min([i for i in valid if i > x], default=None)
        if left is None:
            top[x] = top[right]
        elif right is None:
            top[x] = top[left]
        else:
            t = (x - left) / (right - left)
            top[x] = top[left] * (1 - t) + top[right] * t

    # 滑动平均，去掉像素级抖动（否则 16px 下像毛刺）
    k = smooth
    top = [
        sum(top[max(0, min(w - 1, x + d))] for d in range(-k, k + 1)) / (2 * k + 1)
        for x in range(w)
    ]
    pts = [(x, top[x]) for x in range(w)]
    return _rdp(pts, eps), w


def _rdp(points, eps):
    """Douglas-Peucker 简化，把 500 个采样点压到 20 个左右"""
    if len(points) < 3:
        return points
    (x1, y1), (x2, y2) = points[0], points[-1]
    dx, dy = x2 - x1, y2 - y1
    norm = (dx * dx + dy * dy) ** 0.5 or 1
    idx, best = 0, -1.0
    for i in range(1, len(points) - 1):
        d = abs(dy * points[i][0] - dx * points[i][1] + x2 * y1 - y2 * x1) / norm
        if d > best:
            idx, best = i, d
    if best > eps:
        return _rdp(points[: idx + 1], eps)[:-1] + _rdp(points[idx:], eps)
    return [points[0], points[-1]]


def outline_svg(png, dark_media=True):
    """脊线 + 山脚线闭合成轮廓，只描边不填充，归一化到 1000×1000 画布"""
    ridge, w = _ridge(png, SIL_BASE)
    poly = ridge + [(w - 1, SIL_BASE), (0, SIL_BASE)]
    xs = [p[0] for p in poly]
    ys = [p[1] for p in poly]
    span = max(max(xs) - min(xs), max(ys) - min(ys))
    pad = span * SIL_PAD
    scale = (1000 - 2 * pad) / span
    cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    mp = [
        (round((x - cx) * scale + 500, 1), round((y - cy) * scale + 500, 1))
        for x, y in poly
    ]
    d = "M" + " L".join(f"{x},{y}" for x, y in mp) + " Z"
    style = (
        f"<style>@media (prefers-color-scheme: dark){{path{{stroke:{LIGHT}}}}}</style>"
        if dark_media
        else ""
    )
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000">{style}'
        f'<path fill="none" stroke="{INK}" stroke-width="{OUTLINE_STROKE}" '
        f'stroke-linejoin="round" stroke-linecap="round" d="{d}"/></svg>'
    )


def main():
    from PIL import Image  # noqa: F401  (import 检查在 main 里，避免顶层依赖)

    TMP.mkdir(parents=True, exist_ok=True)
    BRAND.mkdir(parents=True, exist_ok=True)
    d, _ = read_path("Archive-07-山峰图标.svg")

    # 图标：默认直接用设计稿素材（FAVICON_STYLE = "artwork"）；
    # 切到 "outline" 则走旧的「提取山脊重绘轮廓」路线
    if FAVICON_STYLE == "outline":
        line_png = render(svg_peak(d, 0, PEAK_CROP), "peak-line", 512)
        icon_svg = outline_svg(line_png)
        icon_png = render(icon_svg, "outline", 2048)
    else:
        icon_svg = svg_artwork(d, PEAK_VB, FAVICON_RATIO)
        icon_png = render(icon_svg, "artwork", 2048)
    (PUB / "favicon.svg").write_text(icon_svg)

    # --- favicon：透明底（或 FAVICON_PLATE 浅底衬），16/32/48 三档 + ICO ---
    ico_parts = []
    for size in (16, 32, 48):
        img = compose(icon_png, size, FAVICON_PLATE, radius=FAVICON_RADIUS)
        img.save(PUB / f"favicon-{size}.png")
        ico_parts.append(img)
    write_ico(ico_parts, PUB / "favicon.ico")

    # --- 主屏图标（米白底，不透明）---
    compose(icon_png, 180, PAPER).convert("RGB").save(PUB / "apple-touch-icon.png")
    compose(icon_png, 192, PAPER).convert("RGB").save(PUB / "icon-192.png")
    compose(icon_png, 512, PAPER).convert("RGB").save(PUB / "icon-512.png")

    # maskable：内容缩到 62%，落在 80% 安全圈内
    compose(icon_png, 512, PAPER, mark_ratio=0.62).convert("RGB").save(
        PUB / "icon-maskable-512.png"
    )

    # --- UI 用矢量 ---
    (BRAND / "mark.svg").write_text(svg_flat(d, PEAK_VB))
    ld, lvb = read_path("Archive-04-横排版.svg")
    # 横排版内容边界（渲染扫描得到）
    lockup = svg_flat(ld, (216, 382, 1065, 217))
    (BRAND / "lockup.svg").write_text(lockup)
    # 深色主题用反白版：img 不能像 inline SVG 那样继承 currentColor
    (BRAND / "lockup-light.svg").write_text(lockup.replace(INK, "#f3f3f5"))

    print("done ->", PUB)


if __name__ == "__main__":
    main()
