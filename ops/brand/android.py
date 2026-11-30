#!/usr/bin/env python3
"""
把品牌山峰素材灌进 Capacitor 生成的 android 工程资源里。

为什么不装 @capacitor/assets：它依赖 sharp，本机没有预编译包、node-gyp 编译失败。
这里用无头 Chrome 光栅化 SVG（和 ops/brand/build.py 同一套路），只依赖 Pillow。

产物：
  res/mipmap-*/ic_launcher_foreground.png     自适应图标前景（PNG，见下方「为什么不用矢量」）
  res/mipmap-*/ic_launcher.png                传统方图标（米白底 + 山）
  res/mipmap-*/ic_launcher_round.png          圆形图标
  res/mipmap-anydpi-v26/ic_launcher*.xml      指向 PNG 前景 + 纯色底
  res/values/ic_launcher_background.xml       自适应图标底色
  res/drawable*/splash.png                    启动图（米白底 + 居中山）

为什么自适应前景用 PNG 而不是 VectorDrawable：
  1.0.2 用的是矢量前景 + Android 13 的 monochrome 层，真机装上去是个「白底 + 几乎看不见
  的淡山」——同一份 path 在浏览器里光栅化完全正常，说明问题出在设备侧渲染/主题图标那条链上
  （国产 ROM 的开机主题化会读 monochrome，而我们的 monochrome 是纯白，压在 #FAFAFA 底上
  就等于消失）。PNG 前景没有解释器差异，launcher 拿到什么就画什么，这是最稳的组合，
  也是绝大多数 App 的做法。想要主题图标以后可以再加，但别用白色前景。

自适应图标的安全区：108dp 画布，真正露出来的只有中间 72dp，安全圈是 66dp。
素材是 818×347 的长条，宽度给到 0.56×108 = 60dp 就落进安全圈了；
之前给的是 0.62（67dp）——超出安全圈，裁到 72dp 可见区后占 93%，
所以在圆角上看起来「两边顶出去」。

用法：
  python3 ops/brand/android.py
"""
import pathlib
import re
import subprocess

from PIL import Image, ImageDraw

ROOT = pathlib.Path(__file__).resolve().parents[2]
RES = ROOT / "app/android/app/src/main/res"
MARK = ROOT / "app/public/brand/mark.svg"
TMP = pathlib.Path("/tmp/archive-android-assets")
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

INK = "#2E2D2B"
PAPER = (250, 250, 250)
PAPER_HEX = "#FAFAFA"

# 山峰在原稿里的包围盒（mark.svg 的 viewBox 就是这一块）
# 想让它「更大更满」就把窗口收窄，比如 (230, 338, 700, 347) —— 山峰会整体放大，
# 代价是左右两条地纹伸到圆角附近；再窄（620）就开始顶边了，别过。
ART = (102.0, 338.0, 818.0, 347.0)

# 下面几个 ratio 都是「山峰宽度占目标边长」的比例
RATIO_FG = 0.56        # 自适应图标：60dp / 108dp，稳稳落在 66dp 安全圈内
RATIO_LEGACY = 0.72    # 传统方图标：四边留白对称，launcher 再怎么圆角裁也不碰山尖
RATIO_ROUND = 0.64     # 圆形图标：圆形裁切更狠，再收一点
RATIO_SPLASH = 0.50
# 同色描边：原稿是「一笔手绘轮廓线」，线本身约 5 单位粗（818 坐标系）。
# 0 = 完全原样（最忠实，48dp 下偏淡）；3 = 只加一点点肉（约 +60% 线宽），
# 48dp 下能看清又不失去手绘感；再往上就开始把山顶那几笔排线粘成黑块，
# 18 是彻底走样（山顶变成一团黑），别用。
STROKE = 3

DENSITIES = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}
SPLASH_SIZES = {  # (port_w, port_h)
    "mdpi": (320, 480),
    "hdpi": (480, 800),
    "xhdpi": (720, 1280),
    "xxhdpi": (960, 1600),
    "xxxhdpi": (1280, 1920),
}


def path_data() -> str:
    return re.search(r'd="([^"]+)"', MARK.read_text()).group(1)


def art_svg(ratio: float, canvas: float, stroke: int = STROKE) -> str:
    """把山按 ratio×canvas 宽摆进 canvas 见方的画布，居中。"""
    _, _, w, h = ART
    s = ratio * canvas / w
    tx = canvas / 2 - s * (ART[0] + w / 2)
    ty = canvas / 2 - s * (ART[1] + h / 2)
    st = (
        f' stroke="{INK}" stroke-width="{stroke}" '
        f'stroke-linejoin="round" stroke-linecap="round"'
        if stroke
        else ""
    )
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{canvas}" height="{canvas}" '
        f'viewBox="0 0 {canvas} {canvas}">'
        f'<g transform="translate({tx:.4f},{ty:.4f}) scale({s:.6f})">'
        f'<path fill="{INK}" fill-rule="evenodd"{st} d="{path_data()}"/></g></svg>'
    )


def render(svg_text: str, name: str, px: int) -> Image.Image:
    """光栅化一段 SVG，返回透明底图像。

    小于 200px 的（mdpi 那种 48/108）先按 400px 渲染再 BOX 降采样：
    Chrome 在小窗口下截图会偶发空白（108×108 实测整张透明），而且大图缩小
    的采样比它自己在小尺寸上抗锯齿更干净。
    """
    shot = px if px >= 200 else 400
    TMP.mkdir(parents=True, exist_ok=True)
    (TMP / f"{name}.svg").write_text(svg_text)
    (TMP / f"{name}.html").write_text(
        '<!doctype html><body style="margin:0;background:transparent">'
        f'<img src="./{name}.svg" style="display:block;width:{shot}px;height:{shot}px"></body>'
    )
    out = TMP / f"{name}.png"
    if out.exists():
        out.unlink()
    subprocess.run(
        [
            CHROME, "--headless=new", "--no-sandbox",
            f"--user-data-dir={TMP / 'prof'}", "--disable-gpu", "--hide-scrollbars",
            "--default-background-color=00000000", "--force-device-scale-factor=1",
            f"--window-size={shot},{shot}", f"--screenshot={out}", f"file://{TMP / name}.html",
        ],
        capture_output=True,
    )
    if not out.exists():
        raise SystemExit("Chrome 没产出 PNG，检查是否已有 Chrome 在跑")
    im = Image.open(out).convert("RGBA")
    if im.width != px:
        im = im.resize((px, px), Image.BOX)
    return im


def on_paper(art: Image.Image, bg=PAPER, circle=False) -> Image.Image:
    """铺不透明底。

    circle=True 时把圆外的角留成底色的「白」，不是透明：
    老 launcher（API 25 及以下）拿到 ic_launcher_round 是直接画、不再裁剪的，
    留透明角会变成一张带黑角的方块；留底色则怎么显示都说得过去。
    """
    size = art.width
    canvas = Image.new("RGBA", (size, size), bg + (255,))
    canvas.alpha_composite(art)
    if circle:
        mask = Image.new("L", (size * 4, size * 4), 0)
        ImageDraw.Draw(mask).ellipse((0, 0, size * 4 - 1, size * 4 - 1), fill=255)
        mask = mask.resize((size, size), Image.LANCZOS)
        ring = Image.new("RGB", (size, size), bg)
        ring.paste(canvas.convert("RGB"), (0, 0), mask)
        return ring
    return canvas.convert("RGB")


def main():
    # --- 自适应图标：PNG 前景 + 纯色底 ---
    # 模板/历史遗留的前景必须清掉：
    #   drawable-v24/ic_launcher_foreground.xml 是 Capacitor 模板自带的默认前景，
    #   Android 24+ 上 drawable-v24 优先级高于 drawable，会悄悄盖掉我们生成的矢量
    #   （1.0.2 真机显示成「白底 + 一块白三角」就是它）
    for stale in (
        "drawable/ic_launcher_foreground.xml",
        "drawable/ic_launcher_monochrome.xml",
        "drawable-v24/ic_launcher_foreground.xml",
        "drawable-v24/ic_launcher_monochrome.xml",
        "drawable/ic_launcher_background.xml",
    ):
        p = RES / stale
        if p.exists():
            p.unlink()
        d = p.parent
        if d.is_dir() and not any(d.iterdir()):
            d.rmdir()
    (RES / "values/ic_launcher_background.xml").write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n'
        f'    <color name="ic_launcher_background">{PAPER_HEX}</color>\n</resources>\n'
    )

    adaptive = (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
        '    <background android:drawable="@color/ic_launcher_background"/>\n'
        '    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n'
        "</adaptive-icon>\n"
    )
    for name in ("ic_launcher", "ic_launcher_round"):
        (RES / "mipmap-anydpi-v26" / f"{name}.xml").write_text(adaptive)

    # --- 传统 / 圆形图标：按密度直出，不做二次缩放 ---
    for name, k in DENSITIES.items():
        legacy = round(48 * k)
        art = render(art_svg(RATIO_LEGACY, legacy), f"legacy-{name}", legacy)
        on_paper(art).save(RES / f"mipmap-{name}/ic_launcher.png")

        art_r = render(art_svg(RATIO_ROUND, legacy), f"round-{name}", legacy)
        on_paper(art_r, circle=True).save(RES / f"mipmap-{name}/ic_launcher_round.png")

        # 老的 PNG 前景已经不用了（XML 指向 drawable），顺手按新比例重出一份兜底
        fg_px = round(108 * k)
        render(art_svg(RATIO_FG, fg_px), f"fg-{name}", fg_px).save(
            RES / f"mipmap-{name}/ic_launcher_foreground.png"
        )

        # --- 启动图：竖版 + 横版 ---
        pw, ph = SPLASH_SIZES[name]
        for suffix, (w_, h_) in {"port": (pw, ph), "land": (ph, pw)}.items():
            side = min(w_, h_)
            art_s = render(art_svg(RATIO_SPLASH, side), f"splash-{name}-{suffix}", side)
            canvas = Image.new("RGB", (w_, h_), PAPER)
            canvas.paste(
                art_s,
                ((w_ - art_s.width) // 2, (h_ - art_s.height) // 2),
                art_s.split()[-1],
            )
            canvas.save(RES / f"drawable-{suffix}-{name}/splash.png")

    # drawable/splash.png 兜底
    canvas = Image.new("RGB", (480, 800), PAPER)
    art = render(art_svg(RATIO_SPLASH, 480), "splash-default", 480)
    canvas.paste(art, ((480 - art.width) // 2, (800 - art.height) // 2), art.split()[-1])
    canvas.save(RES / "drawable/splash.png")

    print("done ->", RES)


if __name__ == "__main__":
    main()
