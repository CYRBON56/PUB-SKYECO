"""Charte Avis Pro (Skyeco) pour visuels réseaux sociaux.
Couleurs reprises de public/avis-pro/index.html : bleu #0b3d5c, vert #1fa67a, or #f5b301, gris #5b6770, fond #f5f8fa.
"""
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import os, subprocess

BLEU = (11, 61, 92)
BLEU2 = (6, 38, 60)
VERT = (31, 166, 122)
OR = (245, 179, 1)
GRIS = (91, 103, 112)
FOND = (245, 248, 250)
WHITE = (255, 255, 255)
INK = (20, 30, 40)
LGREY = (222, 229, 234)
ROUGE = (214, 69, 65)

F = "/usr/share/fonts/opentype/inter/Inter-%s.otf"
_c = {}


def font(w, s):
    k = (w, int(s))
    if k not in _c:
        _c[k] = ImageFont.truetype(F % w, int(s))
    return _c[k]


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
                assert d.textlength(w, font=fnt) <= maxw, "mot trop long: " + w
        lines.append(cur)
    return lines


def text_block(d, xy, text, fnt, fill, maxw, lh=1.2, align="left", hl=None, hlfill=OR):
    x, y = xy
    hl = hl or set()
    for ln in wrap(d, text, fnt, maxw):
        lw = d.textlength(ln, font=fnt)
        cx = x if align == "left" else x + (maxw - lw) / 2
        for w in ln.split(" "):
            tok = w.strip(".,:;!?…»«")
            d.text((cx, y), w, font=fnt, fill=hlfill if tok in hl else fill)
            cx += d.textlength(w + " ", font=fnt)
        y += fnt.size * lh
    return y


def star(d, cx, cy, r, fill):
    import math
    pts = []
    for i in range(10):
        a = -math.pi / 2 + i * math.pi / 5
        rr = r if i % 2 == 0 else r * 0.45
        pts.append((cx + rr * math.cos(a), cy + rr * math.sin(a)))
    d.polygon(pts, fill=fill)


def stars(d, x, y, r, n, on=OR, off=LGREY, gap=None):
    gap = gap or r * 2.3
    for i in range(5):
        star(d, x + r + i * gap, y + r, r, on if i < n else off)
    return x + 5 * gap


def brand(img, x, y, size=44, dark=True):
    d = ImageDraw.Draw(img)
    f = font("ExtraBold", size)
    c1 = WHITE if dark else BLEU
    d.text((x, y), "Sky", font=f, fill=c1)
    x2 = x + d.textlength("Sky", font=f)
    d.text((x2, y), "eco", font=f, fill=VERT)
    x3 = x2 + d.textlength("eco", font=f)
    d.text((x3, y), " · Avis Pro", font=f, fill=c1)
    return x3 + d.textlength(" · Avis Pro", font=f)


def shadow(img, box, radius=32, off=12, blur=24, alpha=60):
    x0, y0, x1, y1 = box
    sh = Image.new("RGBA", img.size, (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle((x0, y0 + off, x1, y1 + off), radius, fill=(0, 0, 0, alpha))
    img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(blur)))


def card(img, box, radius=32, fill=WHITE, sh=True):
    if sh:
        shadow(img, box, radius)
    ImageDraw.Draw(img).rounded_rectangle(box, radius, fill=fill)


def bg_dark(w, h):
    im = Image.new("RGBA", (w, h), BLEU)
    d = ImageDraw.Draw(im)
    for i in range(h):
        t = i / h
        d.line((0, i, w, i), fill=tuple(int(BLEU[k] * (1 - t) + BLEU2[k] * t) for k in range(3)))
    # étoiles décoratives discrètes
    lay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ld = ImageDraw.Draw(lay)
    for (sx, sy, r) in [(0.9, 0.06, 40), (0.96, 0.2, 22)]:
        star(ld, w * sx, h * sy, r, (255, 255, 255, 18))
    im.alpha_composite(lay)
    return im


def bg_light(w, h):
    im = Image.new("RGBA", (w, h), FOND)
    d = ImageDraw.Draw(im)
    d.rectangle((0, 0, w, 14), fill=VERT)
    return im


def pill(d, xy, text, fnt, fill, txt, padx=24, pady=12, anchor="l"):
    x, y = xy
    tw = d.textlength(text, font=fnt)
    h = fnt.size + 2 * pady
    if anchor == "c":
        x -= (tw + 2 * padx) / 2
    d.rounded_rectangle((x, y, x + tw + 2 * padx, y + h), h / 2, fill=fill)
    d.text((x + padx, y + h / 2), text, font=fnt, fill=txt, anchor="lm")
    return x + tw + 2 * padx, y + h


def check_icon(d, cx, cy, r, bg=VERT, fg=WHITE):
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=bg)
    d.line([(cx - r * 0.45, cy + r * 0.02), (cx - r * 0.12, cy + r * 0.35), (cx + r * 0.48, cy - r * 0.32)], fill=fg, width=max(3, int(r * 0.28)), joint="curve")


def cross_icon(d, cx, cy, r, bg=ROUGE, fg=WHITE):
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=bg)
    k, w = r * 0.38, max(3, int(r * 0.26))
    d.line((cx - k, cy - k, cx + k, cy + k), fill=fg, width=w)
    d.line((cx - k, cy + k, cx + k, cy - k), fill=fg, width=w)


def review_card(img, x, y, w, n, text, who="Client (exemple)", tag="EXEMPLE", fs=34, sh=True):
    """Carte d'avis fictive, style Avis Pro (pas d'imitation de l'interface Google). Retourne le bas."""
    d = ImageDraw.Draw(img)
    ft = font("Medium", fs)
    lines = wrap(d, text, ft, w - 80)
    h = 40 + 56 + 26 + 44 + len(lines) * fs * 1.3 + 36
    card(img, (x, y, x + w, y + h), 28, sh=sh)
    d = ImageDraw.Draw(img)
    d.ellipse((x + 40, y + 40, x + 96, y + 96), fill=LGREY)
    d.text((x + 68, y + 68), "?", font=font("Bold", 30), fill=GRIS, anchor="mm")
    d.text((x + 116, y + 46), who, font=font("Bold", 30), fill=INK)
    pill(d, (x + w - 40 - d.textlength(tag, font=font("Bold", 20)) - 36, y + 46), tag, font("Bold", 20), FOND, GRIS, padx=18, pady=8)
    stars(d, x + 40, y + 122, 17, n, gap=40)
    yy = y + 122 + 44
    for ln in lines:
        d.text((x + 40, yy), ln, font=ft, fill=INK)
        yy += fs * 1.3
    return y + h


def reply_card(img, x, y, w, text, title="Réponse de l'établissement", fs=32, chars=None, sh=True):
    d = ImageDraw.Draw(img)
    ft = font("Regular", fs)
    full = wrap(d, text, ft, w - 100)
    h = 40 + 40 + 20 + len(full) * fs * 1.32 + 36
    card(img, (x, y, x + w, y + h), 28, sh=sh)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((x, y, x + 12, y + h), 6, fill=VERT)
    d.text((x + 50, y + 38), title, font=font("Bold", 28), fill=VERT)
    yy = y + 40 + 40 + 20
    left = chars if chars is not None else 10 ** 9
    for ln in full:
        if left <= 0:
            break
        s = ln[:left]
        left -= len(ln) + 1
        d.text((x + 50, yy), s, font=ft, fill=INK)
        yy += fs * 1.32
    return y + h


def ease(t):
    t = max(0.0, min(1.0, t))
    return 1 - (1 - t) ** 3


def pop(t):
    t = max(0.0, min(1.0, t))
    c1, c3 = 1.70158, 2.70158
    return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2


def with_alpha(img, layer, a):
    a = max(0.0, min(1.0, a))
    if a <= 0:
        return
    if a < 1:
        layer.putalpha(layer.getchannel("A").point(lambda v: int(v * a)))
    img.alpha_composite(layer)


def slide_in(img, draw_fn, t, dy=60):
    """Dessine draw_fn(layer, offset_y) en fondu + glissement."""
    lay = Image.new("RGBA", img.size, (0, 0, 0, 0))
    draw_fn(lay, int(dy * (1 - ease(t))))
    with_alpha(img, lay, ease(t))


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


def stills(scenes, prefix, times):
    """Images de contrôle aux instants absolus donnés."""
    starts, acc = [], 0
    for s in scenes:
        starts.append(acc)
        acc += s[0]
    out = []
    for t in times:
        k = max(i for i in range(len(scenes)) if starts[i] <= t + 1e-9)
        fr = scenes[k][1](t - starts[k], scenes[k][0]).convert("RGB")
        p = f"{prefix}_{t:.1f}s.jpg"
        fr.save(p, quality=80)
        out.append(p)
    return out
