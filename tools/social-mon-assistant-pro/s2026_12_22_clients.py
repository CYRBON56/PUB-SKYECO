"""Nouvel angle (22/12/2026) : « on vous trouve des clients autour de chez vous ».
Remplace les 4 publications 24/12 (reel), 28/12 (post), 31/12 (post), 04/01 (reel).
Usage : python3 s2026_12_22_clients.py <out_dir> [stills|all]"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from s2026_12_08 import *
import s2026_12_08 as base
PRE = "2026-12-22"
SITE = "skyeco.fr"


def cta_post2(name, page):
    im = bg_navy(PW, PH); d = ImageDraw.Draw(im)
    im.alpha_composite(logo(150), ((PW - 150) // 2, 120))
    text_block(d, (80, 310), "Skyeco, l'Assistant Pro", font("ExtraBold", 68), WHITE, 920, align="center")
    y = text_block(d, (80, 450), "On vous trouve des clients près de chez vous", font("ExtraBold", 66), YEL, 920, align="center", lh=1.1)
    bw, bh, by = 700, 116, 760
    d.rounded_rectangle(((PW - bw) / 2, by, (PW + bw) / 2, by + bh), bh / 2, fill=YEL)
    d.text((PW / 2, by + bh / 2), SITE, font=font("ExtraBold", 50), fill=NAVY, anchor="mm")
    d.text((PW / 2, by + bh + 60), "Inscrivez-vous en quelques minutes", font=font("SemiBold", 34), fill=WHITE, anchor="mm")
    av = avatar(110)
    im.alpha_composite(av, (230, 1060))
    d.text((365, 1095), "Cyrille Bon", font=font("Bold", 34), fill=WHITE, anchor="lm")
    d.text((365, 1140), "Dirigeant de Skyeco, 20 ans d'artisan", font=font("Medium", 28), fill=LIGHT, anchor="lm")
    d.text((PW - 80, PH - 80), page, font=font("Medium", 26), fill=LIGHT, anchor="rm")
    save(im, name)


def footer2(im, dark=True, page=None):
    d = ImageDraw.Draw(im)
    d.text((80, PH - 80), SITE, font=font("SemiBold", 28), fill=YEL if dark else NAVY, anchor="lm")
    if page:
        d.text((PW - 80, PH - 80), page, font=font("Medium", 26), fill=LIGHT if dark else GREY, anchor="rm")


def radius_art(im, cx, cy, t=99.0, r0=130):
    lay = Image.new("RGBA", im.size, (0, 0, 0, 0)); d = ImageDraw.Draw(lay)
    for k, r in enumerate((r0, r0 * 2, r0 * 3)):
        d.ellipse((cx - r, cy - r, cx + r, cy + r), outline=(20, 33, 61, 70 - k * 15), width=5, fill=(245, 183, 0, 22 - k * 5))
    pr = (t * 150) % 3 if t < 90 else 0
    if t < 90:
        rr = r0 * pr
        d.ellipse((cx - rr, cy - rr, cx + rr, cy + rr), outline=(245, 183, 0, int(200 * (1 - pr / 3))), width=6)
    for ang, rad in ((20, 1.5), (80, 2.4), (150, 1.8), (200, 2.7), (260, 1.3), (320, 2.2), (120, 2.9), (350, 2.9)):
        x = cx + math.cos(math.radians(ang)) * r0 * rad; y = cy + math.sin(math.radians(ang)) * r0 * rad
        d.ellipse((x - 20, y - 20, x + 20, y + 20), fill=(22, 163, 74, 255)); d.ellipse((x - 8, y - 8, x + 8, y + 8), fill=WHITE)
    im.alpha_composite(lay)
    im.alpha_composite(logo(110), (cx - 55, cy - 55))


def cta2(lt, dur):
    im = BN(); d = ImageDraw.Draw(im)
    s = pop(lt / 0.6); size = max(1, int(220 * s))
    im.alpha_composite(logo(size), ((W - size) // 2, 300 + (220 - size) // 2))
    fade_text(im, (MX, 580), "Skyeco, l'Assistant Pro", font("ExtraBold", 70), WHITE, 920, (lt - 0.2) / 0.5, align="center")
    y = fade_text(im, (MX, 720), "On vous trouve des clients près de chez vous", font("ExtraBold", 74), YEL, 920, (lt - 0.5) / 0.5, align="center", lh=1.1)
    lay = Image.new("RGBA", im.size, (0, 0, 0, 0)); ld = ImageDraw.Draw(lay)
    bw, bh, by = 700, 124, 1200
    pulse = 1 + 0.025 * math.sin(lt * 6) if lt > 1.2 else 1
    bw2, bh2 = bw * pulse, bh * pulse
    ld.rounded_rectangle(((W - bw2) / 2, by + (bh - bh2) / 2, (W + bw2) / 2, by + (bh + bh2) / 2), bh2 / 2, fill=YEL)
    ld.text((W / 2, by + bh / 2), SITE, font=font("ExtraBold", 54), fill=NAVY, anchor="mm")
    with_alpha(im, lay, ease((lt - 0.9) / 0.4))
    fade_text(im, (MX, 1370), "Inscrivez-vous · lien dans la bio", font("SemiBold", 36), LIGHT, 920, (lt - 1.1) / 0.4, align="center")
    return im


# ---------- Reel 1 (24/12) ----------
def a_hook(lt, dur):
    im = BN(); header(im)
    y = fade_text(im, (MX, 400), "Vos futurs clients habitent près de chez vous.", font("ExtraBold", 100), WHITE, MW, 0.5 + lt / 0.3, hl={"près"})
    fade_text(im, (MX, y + 50), "Ils ne savent pas que vous existez.", font("ExtraBold", 66), YEL, MW, (lt - 1.1) / 0.4)
    return im


def a_radius(lt, dur):
    im = BL(); header(im, dark=False)
    y = fade_text(im, (MX, 300), "On diffuse votre travail autour de chez vous.", font("ExtraBold", 74), INK, MW, lt / 0.3)
    radius_art(im, W // 2, 940, lt)
    for i, tx in enumerate(["Vos réalisations", "Vos compétences"]):
        t = ease((lt - 1.2 - i * 0.7) / 0.3)
        if t > 0:
            lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
            pill(ImageDraw.Draw(lay), (MX + i * 370, 1440), tx, font("Bold", 36), NAVY, WHITE, padx=30, pady=18)
            with_alpha(im, lay, t)
    return im


def a_you(lt, dur):
    im = BN(); header(im)
    y = fade_text(im, (MX, 440), "Vous faites votre métier.", font("ExtraBold", 110), WHITE, MW, lt / 0.3)
    fade_text(im, (MX, y + 40), "On vous fait connaître.", font("ExtraBold", 110), YEL, MW, (lt - 0.5) / 0.3)
    return im


def reel_a():
    return [(3.2, a_hook), (5.0, a_radius), (3.4, a_you), (3.4, cta2)]


# ---------- Reel 2 (04/01) ----------
def b_hook(lt, dur):
    im = BN(); header(im)
    y = fade_text(im, (MX, 420), "Du bon travail.", font("ExtraBold", 120), WHITE, MW, 0.5 + lt / 0.3)
    y = fade_text(im, (MX, y + 40), "Mais qui le sait ?", font("ExtraBold", 120), YEL, MW, 0.5 + (lt - 0.4) / 0.3)
    fade_text(im, (MX, y + 60), "Autour de chez vous, personne.", font("SemiBold", 52), LIGHT, MW, (lt - 1.3) / 0.4)
    return im


def b_list(lt, dur):
    im = BL(); header(im, dark=False)
    y = fade_text(im, (MX, 330), "Ce qu'on met en avant", font("ExtraBold", 90), INK, MW, lt / 0.3)
    rows = ["Vos réalisations", "Vos compétences", "Votre secteur d'intervention"]
    yy = y + 70
    for i, r in enumerate(rows):
        t = ease((lt - 0.5 - i * 0.7) / 0.3)
        if t > 0:
            lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
            card(lay, (MX, yy, MX + MW, yy + 180), radius=30)
            ld = ImageDraw.Draw(lay); check_icon(ld, MX + 70, yy + 90, 36)
            f = font("Bold", 42); n = len(wrap(ld, r, f, 690))
            text_block(ld, (MX + 135, yy + 90 - n * 27), r, f, INK, 690, lh=1.3)
            with_alpha(im, lay, t)
        yy += 210
    fade_text(im, (MX, yy + 40), "Dans un rayon autour de chez vous.", font("SemiBold", 48), NAVY, MW, (lt - 2.8) / 0.4)
    return im


def b_then(lt, dur):
    im = BN(); header(im)
    pl = Image.new("RGBA", im.size, (0, 0, 0, 0))
    pill(ImageDraw.Draw(pl), (MX, 360), "ET ENSUITE, SI VOUS VOULEZ", font("Bold", 32), YEL, NAVY)
    with_alpha(im, pl, ease(lt / 0.3))
    t = ease((lt - 0.4) / 0.5)
    lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
    y0 = 520 + 60 * (1 - t)
    card(lay, (MX, y0, MX + MW, y0 + 430), radius=36)
    ld = ImageDraw.Draw(lay)
    lay.alpha_composite(logo(90), (MX + 40, int(y0 + 40)))
    text_block(ld, (MX + 40, y0 + 170), "Une secrétaire IA qui répond à vos appels, 24 h/24.", font("ExtraBold", 54), INK, MW - 80, lh=1.2)
    with_alpha(im, lay, t)
    return im


def reel_b():
    return [(3.2, b_hook), (4.6, b_list), (3.8, b_then), (3.4, cta2)]


# ---------- Carrousels ----------
def comment():  # 28/12
    n = f"{PRE}_clients-comment"
    im = bg_navy(PW, PH); d = ImageDraw.Draw(im)
    brand_row(im, 80, 80, 64)
    pill(d, (80, 300), "NOUVEAU", font("Bold", 30), YEL, NAVY)
    y = text_block(d, (80, 410), "Et si on vous trouvait des clients près de chez vous ?", font("ExtraBold", 92), WHITE, 920, lh=1.08, hl={"clients"})
    text_block(d, (80, y + 40), "Comment ça marche, en 3 étapes.", font("ExtraBold", 50), YEL, 920)
    pill(d, (80, PH - 200), "Glissez  →", font("Bold", 34), WHITE, NAVY)
    d.text((PW - 80, PH - 80), "1/3", font=font("Medium", 26), fill=LIGHT, anchor="rm")
    save(im, f"{n}_1")
    im = bg_light(PW, PH); d = ImageDraw.Draw(im)
    brand_row(im, 80, 80, 56, color=NAVY)
    y = text_block(d, (80, 190), "Comment ça marche", font("ExtraBold", 72), INK, 920)
    steps = [("Vous nous dites votre métier", "Vos compétences et le secteur où vous travaillez."),
             ("On diffuse votre travail", "Autour de chez vous, dans un rayon que vous choisissez."),
             ("On vous fait connaître", "Les habitants de votre secteur découvrent ce que vous savez faire.")]
    yy = y + 50
    for i, (t, s) in enumerate(steps):
        card(im, (80, yy, PW - 80, yy + 240), radius=28)
        d = ImageDraw.Draw(im)
        num_icon(d, 160, yy + 120, 44, i + 1)
        d.text((240, yy + 70), t, font=font("Bold", 38), fill=INK, anchor="lm")
        text_block(d, (240, yy + 112), s, font("Medium", 30), GREY, 700, lh=1.3)
        yy += 270
    footer2(im, dark=False, page="2/3")
    save(im, f"{n}_2")
    cta_post2(f"{n}_3", "3/3")


def nouvelan():  # 31/12
    n = f"{PRE}_clients-2027"
    im = bg_navy(PW, PH); d = ImageDraw.Draw(im)
    brand_row(im, 80, 80, 64)
    pill(d, (80, 300), "2027", font("Bold", 30), YEL, NAVY)
    y = text_block(d, (80, 410), "En 2027, faites-vous connaître autour de chez vous.", font("ExtraBold", 92), WHITE, 920, lh=1.08, hl={"connaître"})
    text_block(d, (80, y + 40), "Bonne année à tous les artisans.", font("ExtraBold", 48), YEL, 920)
    pill(d, (80, PH - 200), "Glissez  →", font("Bold", 34), WHITE, NAVY)
    d.text((PW - 80, PH - 80), "1/3", font=font("Medium", 26), fill=LIGHT, anchor="rm")
    save(im, f"{n}_1")
    im = bg_light(PW, PH); d = ImageDraw.Draw(im)
    brand_row(im, 80, 80, 56, color=NAVY)
    text_block(d, (80, 190), "Ce qu'on met en avant pour vous", font("ExtraBold", 68), INK, 920)
    items = [("Vos réalisations", "Ce que vous avez déjà fait, montré à ceux qui habitent à côté."),
             ("Vos compétences", "Ce que vous savez faire, dit simplement."),
             ("Votre secteur", "Un rayon autour de chez vous, pas toute la France.")]
    yy = 380
    for t, s in items:
        card(im, (80, yy, PW - 80, yy + 255), radius=28)
        d = ImageDraw.Draw(im)
        d.rounded_rectangle((80, yy, 96, yy + 255), 8, fill=YEL)
        d.text((135, yy + 70), t, font=font("ExtraBold", 46), fill=INK, anchor="lm")
        text_block(d, (135, yy + 125), s, font("Medium", 31), GREY, 830, lh=1.3)
        yy += 285
    footer2(im, dark=False, page="2/3")
    save(im, f"{n}_2")
    cta_post2(f"{n}_3", "3/3")


def stills(name, scenes):
    for i, (dur, fn) in enumerate(scenes):
        fn(dur, dur).convert("RGB").save(f"{OUT}/chk_{name}_{i}.jpg", quality=80)
        fn(1.0, dur).convert("RGB").save(f"{OUT}/chk_{name}_{i}early.jpg", quality=80)


if __name__ == "__main__":
    comment(); nouvelan()
    stills("a", reel_a()); stills("b", reel_b())
    if base.MODE == "all":
        render(f"{OUT}/{PRE}_reel_clients-proximite.mp4", reel_a())
        render(f"{OUT}/{PRE}_reel_clients-qui-le-sait.mp4", reel_b())
