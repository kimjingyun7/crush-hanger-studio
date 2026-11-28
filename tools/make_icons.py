#!/usr/bin/env python3
"""CRUSH 행거 스튜디오 아이콘 생성기 (옷걸이 + 옷 실루엣)."""
import math
import os
from PIL import Image, ImageDraw, ImageFilter

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # 앱 루트
OUT = os.path.join(BASE, "icons")
ART = 1000          # 아이콘 아트 좌표계
SS = 2              # 슈퍼샘플링


def vgrad(size, top, bottom):
    g = Image.new("RGB", (1, 2), top)
    g.putpixel((0, 1), bottom)
    return g.resize((size, size), Image.BICUBIC)


def hexc(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def cubic(p0, p1, p2, p3, n=40):
    out = []
    for i in range(n):
        t = i / n
        mt = 1 - t
        out.append((
            mt ** 3 * p0[0] + 3 * mt ** 2 * t * p1[0] + 3 * mt * t ** 2 * p2[0] + t ** 3 * p3[0],
            mt ** 3 * p0[1] + 3 * mt ** 2 * t * p1[1] + 3 * mt * t ** 2 * p2[1] + t ** 3 * p3[1],
        ))
    return out


BODY_SEGMENTS = [
    ((66, 256), (120, 240), (220, 205), (330, 180)),
    ((330, 180), (400, 164), (450, 151), (500, 148)),
    ((500, 148), (550, 151), (600, 164), (670, 180)),
    ((670, 180), (780, 205), (880, 240), (934, 256)),
    ((934, 256), (948, 261), (948, 273), (934, 278)),
    ((934, 278), (880, 274), (780, 262), (670, 238)),
    ((670, 238), (600, 219), (550, 207), (500, 204)),
    ((500, 204), (450, 207), (400, 219), (330, 238)),
    ((330, 238), (220, 262), (120, 274), (66, 280)),
    ((66, 280), (52, 275), (52, 261), (66, 256)),
]

SWEATER = [
    (368, 352), (330, 360), (268, 392), (196, 616), (282, 646), (356, 470),
    (346, 812), (654, 812), (644, 470), (718, 646), (804, 616), (732, 392),
    (670, 360), (632, 352), (588, 366), (500, 404), (412, 366),
]


def art(make_hook=True):
    """1000x1000 RGBA 아트 (배경 없음)."""
    S = ART * SS
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    k = S / ART

    def T(p):
        return (p[0] * k, p[1] * k)

    # ── 옷걸이 (뒤) ──
    hanger_w = 640.0
    hs = hanger_w / 1000.0
    hox = (ART - 1000 * hs) / 2
    hoy = 210.0

    def H(p):
        return ((p[0] * hs + hox) * k, (p[1] * hs + hoy) * k)

    body_pts = []
    for seg in BODY_SEGMENTS:
        body_pts.extend(cubic(*seg, n=26))
    bmask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(bmask).polygon([H(p) for p in body_pts], fill=255)
    wood = vgrad(S, hexc("#e7c69c"), hexc("#a9763d"))
    hanger = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    hanger.paste(wood, (0, 0), bmask)

    # 어깨 그림자
    sh = Image.new("L", (S, S), 0)
    sd = ImageDraw.Draw(sh)
    bot = []
    for seg in BODY_SEGMENTS[5:9]:
        bot.extend(cubic(*seg, n=26))
    sd.line([H(p) for p in bot], fill=140, width=max(2, int(S * 0.012)), joint="curve")
    sh = sh.filter(ImageFilter.GaussianBlur(S * 0.012))
    sh = Image.composite(sh, Image.new("L", (S, S), 0), bmask)
    dark = Image.new("RGBA", (S, S), (70, 40, 16, 0))
    dark.putalpha(sh)
    hanger = Image.alpha_composite(hanger, dark)

    # ── 고리 ──
    hook = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    hd = ImageDraw.Draw(hook)
    w = max(4, int(S * 0.021))
    hy, hr = 96, 44
    pts = [(500, 152), (500, hy)]
    for i in range(41):
        a = math.pi * (1 - i / 40)
        pts.append((500 + hr + hr * math.cos(a), hy - hr * math.sin(a)))
    pts += [(500 + 2 * hr - 4, hy + 30), (500 + 2 * hr - 18, hy + 38)]
    hp = [H(p) for p in pts]
    hd.line(hp, fill=hexc("#d9dee2") + (255,), width=w, joint="curve")
    hd.line([(x + w * .28, y + w * .28) for x, y in hp[:-1]], fill=hexc("#7d858c") + (210,),
            width=max(2, w // 4), joint="curve")

    # ── 옷 그림자 ──
    smask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(smask).polygon([T(p) for p in SWEATER], fill=255)
    sshadow = smask.filter(ImageFilter.GaussianBlur(S * 0.016))
    shadow_layer = Image.new("RGBA", (S, S), (40, 30, 20, 0))
    shadow_layer.putalpha(sshadow.point(lambda v: int(v * 0.35)))
    shadow_layer = shadow_layer.transform(
        (S, S), Image.AFFINE, (1, 0, 0, 0, 1, -S * 0.012), resample=Image.BICUBIC)

    # ── 옷 본체 ──
    body = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    cl_mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(cl_mask).polygon([T(p) for p in SWEATER], fill=255)
    fabric = vgrad(S, hexc("#4a4137"), hexc("#2b2520"))
    body.paste(fabric, (0, 0), cl_mask)

    # 넥라인 안쪽 어둠
    neck = Image.new("L", (S, S), 0)
    nd = ImageDraw.Draw(neck)
    nd.ellipse([T((440, 356))[0], T((440, 356))[1], T((560, 356))[0] + 1, T((560, 470))[1]],
               fill=255)
    neck = Image.composite(neck, Image.new("L", (S, S), 0), cl_mask)
    neck = neck.filter(ImageFilter.GaussianBlur(S * 0.011))
    nlayer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    nlayer.putalpha(neck.point(lambda v: int(v * 0.40)))
    body = Image.alpha_composite(body, nlayer)

    # 밑단 시보리
    rib = Image.new("L", (S, S), 0)
    ImageDraw.Draw(rib).rectangle([T((346, 772))[0], T((346, 772))[1],
                                   T((654, 812))[0], T((654, 812))[1]], fill=34)
    rib = Image.composite(rib, Image.new("L", (S, S), 0), cl_mask)
    rlayer = Image.new("RGBA", (S, S), (255, 250, 240, 0))
    rlayer.putalpha(rib)
    body = Image.alpha_composite(body, rlayer)

    # ── 합성 ──
    out = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    out = Image.alpha_composite(out, hanger)
    out = Image.alpha_composite(out, shadow_layer)
    out = Image.alpha_composite(out, body)
    if make_hook:
        out = Image.alpha_composite(out, hook)
    return out


def background(size, radius_ratio=0.0):
    S = size * SS * 2
    im = vgrad(S, hexc("#fdf8ef"), hexc("#f0e4d0")).convert("RGBA")
    glow = Image.new("L", (S, S), 0)
    ImageDraw.Draw(glow).ellipse([-S * .25, -S * .5, S * 1.25, S * .5], fill=110)
    glow = glow.filter(ImageFilter.GaussianBlur(S * .09))
    wl = Image.new("RGBA", (S, S), (255, 253, 247, 0))
    wl.putalpha(glow)
    im = Image.alpha_composite(im, wl)
    if radius_ratio:
        r = int(S * radius_ratio)
        mask = Image.new("L", (S, S), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], radius=r, fill=255)
        out = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        out.paste(im, (0, 0), mask)
        im = out
    return im.resize((size, size), Image.LANCZOS)


def make(path, size, art_scale=1.0, radius_ratio=0.22):
    bg = background(size, radius_ratio)
    a = art()
    if art_scale != 1.0:
        n = max(1, int(size * SS))
        a = a.resize((n, n), Image.LANCZOS)
        inner = int(n * art_scale)
        layer = Image.new("RGBA", (n, n), (0, 0, 0, 0))
        small = a.resize((inner, inner), Image.LANCZOS)
        layer.paste(small, ((n - inner) // 2, (n - inner) // 2), small)
        a = layer
    else:
        a = a.resize((size, size), Image.LANCZOS)
    out = Image.alpha_composite(bg, a.resize((size, size), Image.LANCZOS))
    out.save(path, "PNG", optimize=True)
    print("saved", path, out.size, os.path.getsize(path) // 1024, "KB")


def main():
    os.makedirs(OUT, exist_ok=True)
    make(os.path.join(OUT, "icon-192.png"), 192, 1.0, 0.22)
    make(os.path.join(OUT, "icon-512.png"), 512, 1.0, 0.22)
    make(os.path.join(OUT, "icon-maskable-192.png"), 192, 0.74, 0.0)
    make(os.path.join(OUT, "icon-maskable-512.png"), 512, 0.74, 0.0)
    make(os.path.join(OUT, "apple-touch-icon.png"), 180, 0.88, 0.0)
    make(os.path.join(OUT, "favicon-32.png"), 32, 1.0, 0.22)


if __name__ == "__main__":
    main()
