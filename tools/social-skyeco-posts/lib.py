"""Charte Skyeco, l'Assistant Pro (Skyeco) pour visuels réseaux sociaux.
Couleurs reprises de public/mon-assistant-pro/index.html : navy #14213D, navy2 #1E3160, jaune #F5B700.
Logo : rond jaune, onde de voix (3 barres) qui finit en coche, en navy.
"""
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import math, os, subprocess

NAVY = (20, 33, 61)
NAVY2 = (30, 49, 96)
YEL = (245, 183, 0)
BG = (246, 247, 251)
WHITE = (255, 255, 255)
INK = (26, 31, 46)
GREY = (91, 100, 118)
LINE = (227, 230, 238)
GREEN = (22, 163, 74)
RED = (220, 60, 50)
ORANGE = (217, 119, 6)
BLUE = (37, 99, 235)
LIGHT = (200, 210, 232)

F = "/usr/share/fonts/opentype/inter/Inter-%s.otf"
_cache = {}


def font(w, s):
    k = (w, s)
    if k not in _cache:
        _cache[k] = ImageFont.truetype(F % w, s)
    return _cache[k]


def wrap(d, text, fnt, maxw):
    lines = []
    for para in text.split("\n"):
        cur = ""
        for w in para.split(" "):
            t = (cur + " " + w).strip()
            if d.textlength(t, font=fnt) <= maxw:
                cur = t
            else:
                if cur:
                    lines.append(cur)
                cur = w
        lines.append(cur)
    return lines


def check_fit(d, text, fnt, maxw):
    for ln in wrap(d, text, fnt, maxw):
        for w in ln.split(" "):
            assert d.textlength(w, font=fnt) <= maxw, f"mot trop long: {w}"


def text_block(d, xy, text, fnt, fill, maxw, lh=1.18, align="left", hl=None, hlfill=YEL):
    check_fit(d, text, fnt, maxw)
    x, y = xy
    hl = hl or set()
    for ln in wrap(d, text, fnt, maxw):
        lw = d.textlength(ln, font=fnt)
        cx = x if align == "left" else x + (maxw - lw) / 2
        for w in ln.split(" "):
            token = w.strip(".,:;!?…»«")
            d.text((cx, y), w, font=fnt, fill=hlfill if token in hl else fill)
            cx += d.textlength(w + " ", font=fnt)
        y += fnt.size * lh
    return y


def logo(size):
    S = 8
    im = Image.new("RGBA", (64 * S, 64 * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.ellipse((2 * S, 2 * S, 62 * S, 62 * S), fill=YEL)

    def ln(pts, w):
        pts = [(a * S, b * S) for a, b in pts]
        d.line(pts, fill=NAVY, width=int(w * S), joint="curve")
        for p in (pts[0], pts[-1]):
            r = w * S / 2
            d.ellipse((p[0] - r, p[1] - r, p[0] + r, p[1] + r), fill=NAVY)
    ln([(13, 32), (13, 36)], 4)
    ln([(19, 27), (19, 41)], 4)
    ln([(25, 30), (25, 38)], 4)
    ln([(31, 33), (38, 40), (52, 23)], 6)
    return im.resize((size, size), Image.LANCZOS)


def brand_row(img, x, y, size=64, color=WHITE):
    img.alpha_composite(logo(size), (x, y))
    d = ImageDraw.Draw(img)
    d.text((x + size + 18, y + size * 0.5), "Skyeco, l'Assistant Pro", font=font("ExtraBold", int(size * 0.48)), fill=color, anchor="lm")


def shadow(img, box, radius=36, off=14, blur=28, alpha=70):
    x0, y0, x1, y1 = box
    sh = Image.new("RGBA", img.size, (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle((x0, y0 + off, x1, y1 + off), radius, fill=(0, 0, 0, alpha))
    img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(blur)))


def card(img, box, radius=32, fill=WHITE, sh=True):
    if sh:
        shadow(img, box, radius)
    ImageDraw.Draw(img).rounded_rectangle(box, radius, fill=fill)


def bg_navy(w, h):
    im = Image.new("RGBA", (w, h), NAVY)
    d = ImageDraw.Draw(im)
    for i in range(h):
        t = i / h
        d.line((0, i, w, i), fill=tuple(int(NAVY[k] * (1 - t) + NAVY2[k] * t) for k in range(3)))
    # onde décorative discrète
    g = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    gd = ImageDraw.Draw(g)
    for i in range(0, w, 36):
        hh = 30 + 26 * abs(math.sin(i / 55))
        gd.rounded_rectangle((i, h - 90 - hh, i + 14, h - 90 + hh), 7, fill=(245, 183, 0, 16))
    im.alpha_composite(g)
    return im


def bg_light(w, h):
    im = Image.new("RGBA", (w, h), BG)
    d = ImageDraw.Draw(im)
    for x in range(0, w, 48):
        for y in range(0, h, 48):
            d.ellipse((x - 1.5, y - 1.5, x + 1.5, y + 1.5), fill=(20, 33, 61, 22))
    return im


def pill(d, xy, text, fnt, fill, txt, padx=26, pady=14, anchor="l"):
    x, y = xy
    tw = d.textlength(text, font=fnt)
    h = fnt.size + 2 * pady
    if anchor == "c":
        x = x - (tw + 2 * padx) / 2
    d.rounded_rectangle((x, y, x + tw + 2 * padx, y + h), h / 2, fill=fill)
    d.text((x + padx, y + h / 2), text, font=fnt, fill=txt, anchor="lm")
    return x + tw + 2 * padx, y + h


def check_icon(d, cx, cy, r, bg=GREEN, fg=WHITE):
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=bg)
    w = max(3, int(r * 0.28))
    d.line([(cx - r * 0.45, cy + r * 0.02), (cx - r * 0.12, cy + r * 0.35), (cx + r * 0.48, cy - r * 0.32)], fill=fg, width=w, joint="curve")


def num_icon(d, cx, cy, r, n, bg=YEL, fg=NAVY):
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=bg)
    d.text((cx, cy), str(n), font=font("ExtraBold", int(r * 1.1)), fill=fg, anchor="mm")


def mic_icon(d, cx, cy, s, col=NAVY):
    d.rounded_rectangle((cx - s * 0.35, cy - s, cx + s * 0.35, cy + s * 0.2), s * 0.35, fill=col)
    d.arc((cx - s * 0.65, cy - s * 0.6, cx + s * 0.65, cy + s * 0.55), 0, 180, fill=col, width=max(3, int(s * 0.14)))
    d.line((cx, cy + s * 0.55, cx, cy + s * 0.9), fill=col, width=max(3, int(s * 0.14)))
    d.line((cx - s * 0.4, cy + s * 0.9, cx + s * 0.4, cy + s * 0.9), fill=col, width=max(3, int(s * 0.14)))


def ease(t):
    t = max(0.0, min(1.0, t))
    return 1 - (1 - t) ** 3


def pop(t):
    t = max(0.0, min(1.0, t))
    c1, c3 = 1.70158, 2.70158
    return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2


def with_alpha(img, layer, a):
    if a <= 0:
        return
    if a < 1:
        layer.putalpha(layer.getchannel("A").point(lambda v: int(v * a)))
    img.alpha_composite(layer)


def fade_text(img, xy, text, fnt, fill, maxw, t, lh=1.12, align="left", hl=None, hlfill=YEL, dy=40):
    a = ease(t)
    d0 = ImageDraw.Draw(img)
    if a <= 0:
        return xy[1] + fnt.size * lh * len(wrap(d0, text, fnt, maxw))
    lay = Image.new("RGBA", img.size, (0, 0, 0, 0))
    y = text_block(ImageDraw.Draw(lay), (xy[0], xy[1] + dy * (1 - a)), text, fnt, fill, maxw, lh=lh, align=align, hl=hl, hlfill=hlfill)
    with_alpha(img, lay, a)
    return y - dy * (1 - a)


def phone(img, x, y, w, h):
    shadow(img, (x, y, x + w, y + h), radius=70, off=20, blur=30, alpha=90)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((x, y, x + w, y + h), 70, fill=(18, 22, 30))
    d.rounded_rectangle((x + 18, y + 18, x + w - 18, y + h - 18), 56, fill=(242, 242, 247))
    d.rounded_rectangle((x + w / 2 - 80, y + 34, x + w / 2 + 80, y + 70), 18, fill=(18, 22, 30))
    return (x + 18, y + 18, x + w - 18, y + h - 18)


def render(path, scenes, W=1080, H=1920, FPS=30, XF=0.3):
    total = sum(s[0] for s in scenes)
    n = int(round(total * FPS))
    tmp = path + ".tmp.mp4"
    p = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                          "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo", "-shortest", "-c:v", "libx264", "-preset", "veryfast", "-crf", "19",
                          "-pix_fmt", "yuv420p", "-profile:v", "high", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", tmp], stdin=subprocess.PIPE)
    starts, acc = [], 0
    for s in scenes:
        starts.append(acc)
        acc += s[0]
    for f in range(n):
        t = f / FPS
        k = max(i for i in range(len(scenes)) if starts[i] <= t + 1e-9)
        lt = t - starts[k]
        fr = scenes[k][1](lt, scenes[k][0])
        if k > 0 and lt < XF:
            prev = scenes[k - 1][1](scenes[k - 1][0], scenes[k - 1][0])
            fr = Image.blend(prev.convert("RGB"), fr.convert("RGB"), ease(lt / XF))
        p.stdin.write(fr.convert("RGB").tobytes())
    p.stdin.close()
    assert p.wait() == 0
    os.replace(tmp, path)
