"""Skyeco Posts — 2 vidéos motion design verticales (1080x1920, 30fps) :
(1) le connecteur (publication automatique sur les réseaux)
(2) l'appli (créer un carrousel à partir de photos de chantier)
Même charte que Skyeco (navy #14213D, jaune #F5B700), + bleu (#3b82f6) repris
de la page skyeco.fr/post pour distinguer "Posts" du reste de la gamme.
Usage : python3 videos.py <out_dir> [stills|all]
"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *

OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/out"
MODE = sys.argv[2] if len(sys.argv) > 2 else "all"
os.makedirs(OUT, exist_ok=True)

BLUE = (59, 130, 246)
URL = "skyeco.fr/post"

W, H = 1080, 1920
_bn = bg_navy(W, H)
_bl = bg_light(W, H)
BN = lambda: _bn.copy()
BL = lambda: _bl.copy()
MX = 80
MW = 860


def header(im, dark=True):
    # Marque autonome "Skyeco Posts" — produit vendu à tout artisan, indépendant
    # de Mon Assistant Pro / RMS (pas de mention "Skyeco, l'Assistant Pro" ici).
    size = 68
    color = WHITE if dark else NAVY
    im.alpha_composite(logo(size), (MX, 130))
    d = ImageDraw.Draw(im)
    d.text((MX + size + 20, 130 + size * 0.5), "Skyeco Posts", font=font("ExtraBold", int(size * 0.56)), fill=color, anchor="lm")


def cta_scene(lt, dur):
    im = BN()
    d = ImageDraw.Draw(im)
    s = pop(lt / 0.6)
    size = max(1, int(190 * s))
    im.alpha_composite(logo(size), ((W - size) // 2, 300 + (190 - size) // 2))
    fade_text(im, (MX, 540), "Skyeco Posts", font("ExtraBold", 84), WHITE, 920, (lt - 0.2) / 0.5, align="center")
    fade_text(im, (MX, 650), "Vos photos de chantier,\ndevenues posts TikTok", font("Medium", 38), LIGHT, 920, (lt - 0.3) / 0.5, align="center", lh=1.3)
    y = fade_text(im, (MX, 850), "3 carrousels offerts", font("ExtraBold", 92), YEL, 920, (lt - 0.55) / 0.5, align="center")
    fade_text(im, (MX, y + 10), "Puis 9 € HT / mois · sans engagement", font("SemiBold", 36), WHITE, 920, (lt - 0.75) / 0.5, align="center")
    lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
    ld = ImageDraw.Draw(lay)
    bw, bh, by = 760, 124, 1200
    pulse = 1 + 0.025 * math.sin(lt * 6) if lt > 1.2 else 1
    bw2, bh2 = bw * pulse, bh * pulse
    ld.rounded_rectangle(((W - bw2) / 2, by + (bh - bh2) / 2, (W + bw2) / 2, by + (bh + bh2) / 2), bh2 / 2, fill=YEL)
    ld.text((W / 2, by + bh / 2), URL, font=font("ExtraBold", 46), fill=NAVY, anchor="mm")
    with_alpha(im, lay, ease((lt - 0.9) / 0.4))
    fade_text(im, (MX, 1370), "Lien dans la bio", font("SemiBold", 36), LIGHT, 920, (lt - 1.1) / 0.4, align="center")
    return im


# ========================= VIDÉO 1 : LE CONNECTEUR =========================
_LOGO_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "logos")


def _load_logo(name):
    p = os.path.join(_LOGO_DIR, name)
    return Image.open(p).convert("RGBA") if os.path.exists(p) else None


ICON_INSTAGRAM = _load_logo("instagram.png")
ICON_TIKTOK = _load_logo("tiktok.png")
ICON_FACEBOOK = _load_logo("facebook.png")

RESEAUX = [
    ("Instagram", (225, 48, 108), ICON_INSTAGRAM),
    ("TikTok", (20, 20, 20), ICON_TIKTOK),
    ("Facebook", (24, 119, 242), ICON_FACEBOOK),
    ("Google Business", (66, 133, 244), None),
]


def photo_icon(d, cx, cy, s, col=NAVY):
    # Icône "image" dessinée (cadre + soleil + montagnes) — pas d'emoji (glyphe absent de la police Inter).
    w, h = s * 1.8, s * 1.3
    x0, y0 = cx - w / 2, cy - h / 2
    x1, y1 = cx + w / 2, cy + h / 2
    lw = max(3, int(s * 0.1))
    d.rounded_rectangle((x0, y0, x1, y1), s * 0.18, outline=col, width=lw)
    sr = s * 0.15
    scx, scy = x0 + w * 0.28, y0 + h * 0.3
    d.ellipse((scx - sr, scy - sr, scx + sr, scy + sr), fill=col)
    d.polygon([(x0 + w * 0.08, y1 - lw * 0.6), (x0 + w * 0.38, y0 + h * 0.3), (x0 + w * 0.64, y1 - lw * 0.6)], fill=col)
    d.polygon([(x0 + w * 0.46, y1 - lw * 0.6), (x0 + w * 0.73, y0 + h * 0.15), (x1 - w * 0.06, y1 - lw * 0.6)], fill=col)


def net_badge(d, x, y, w, h, nom, col, t, icon=None):
    a = ease(t)
    if a <= 0:
        return
    lay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ld = ImageDraw.Draw(lay)
    if icon is not None:
        # Carte blanche + logo officiel de la plateforme (asset fourni par
        # l'utilisateur, récupéré sur la page de marque officielle — pas une
        # recréation du logo).
        ld.rounded_rectangle((0, 0, w, h), h / 2, fill=WHITE)
        isz = h - 22
        ic = icon.resize((isz, isz), Image.LANCZOS)
        lay.alpha_composite(ic, (11, (h - isz) // 2))
        ld.text((h + 8, h / 2), nom, font=font("Bold", 34), fill=INK, anchor="lm")
    else:
        ld.rounded_rectangle((0, 0, w, h), h / 2, fill=col)
        ld.ellipse((14, h / 2 - 16, 46, h / 2 + 16), fill=WHITE)
        check_icon(ld, 30, h / 2, 13, bg=(0, 0, 0, 0), fg=col)
        ld.text((62, h / 2), nom, font=font("Bold", 34), fill=WHITE, anchor="lm")
    return lay, a


def c_hook(lt, dur):
    im = BN()
    header(im)
    y = fade_text(im, (MX, 360), "Votre carrousel est prêt.", font("ExtraBold", 90), WHITE, MW, lt / 0.3, lh=1.1)
    y = fade_text(im, (MX, y + 30), "Il se publie tout seul.", font("ExtraBold", 90), YEL, MW, (lt - 0.5) / 0.3, lh=1.1, hl={"seul."})
    # carte carrousel qui "part"
    t = ease((lt - 1.0) / 0.4)
    if t > 0:
        lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
        dx = -40 * t
        x0, y0 = MX + dx, y + 100
        card(lay, (x0, y0, x0 + 420, y0 + 420), radius=36, fill=(236, 240, 248))
        ld = ImageDraw.Draw(lay)
        ld.rounded_rectangle((x0 + 24, y0 + 24, x0 + 420 - 24, y0 + 420 - 150), 20, fill=(190, 200, 220))
        photo_icon(ld, x0 + 210, y0 + 150, 55, col=NAVY)
        ld.text((x0 + 210, y0 + 350), "Carrousel · 5 diapos", font=font("SemiBold", 28), fill=INK, anchor="mm")
        # flèche d'envoi
        ar = ease((lt - 1.3) / 0.4)
        if ar > 0:
            ax = x0 + 420 + 20 + 120 * ar
            ld.line((x0 + 460, y0 + 210, ax, y0 + 210), fill=YEL, width=10)
            ld.polygon([(ax, y0 + 190), (ax, y0 + 230), (ax + 30, y0 + 210)], fill=YEL)
        with_alpha(im, lay, t)
    return im


def c_badges(lt, dur):
    im = BN()
    header(im)
    y = fade_text(im, (MX, 300), "Sur tous vos réseaux.\nEn même temps.", font("ExtraBold", 88), WHITE, MW, lt / 0.3, lh=1.12)
    yy = y + 90
    for i, (nom, col, icon) in enumerate(RESEAUX):
        t = (lt - 0.3 - i * 0.45) / 0.35
        res = net_badge(ImageDraw.Draw(im), MX, yy, 560, 96, nom, col, t, icon=icon)
        if res:
            lay, a = res
            im.alpha_composite(lay, (MX, int(yy)))
            # petit check qui apparaît une fois posté
            if a >= 1:
                d = ImageDraw.Draw(im)
                check_icon(d, MX + 560 + 60, yy + 48, 30)
        yy += 120
    fade_text(im, (MX, yy + 60), "Instagram reste le canal principal ;\nles autres suivent s'ils sont connectés.", font("Medium", 32), LIGHT, MW, (lt - 2.3) / 0.4, lh=1.3)
    return im


def c_setup(lt, dur):
    im = BL()
    header(im, dark=False)
    y = fade_text(im, (MX, 300), "Une seule chose à faire :", font("ExtraBold", 80), INK, MW, lt / 0.3)
    y = fade_text(im, (MX, y + 20), "connecter vos comptes.", font("ExtraBold", 80), BLUE, MW, (lt - 0.35) / 0.3, hl={"comptes."}, hlfill=BLUE)
    # Explication en schéma connecté (nœuds numérotés reliés par un trait),
    # pour montrer concrètement le mécanisme étape par étape plutôt que de
    # simples cartes isolées.
    steps = [
        ("Connectez vos comptes", "Instagram, TikTok, Facebook, votre fiche Google — une seule fois."),
        ("Un carrousel est généré", "depuis vos photos de chantier, par l'IA de l'appli Skyeco Posts."),
        ("Il part tout seul", "sur chaque réseau connecté, sans rien faire de plus."),
    ]
    centers = []
    yy = y + 100
    for i in range(len(steps)):
        centers.append(yy + 95)
        yy += 215

    # Trait de liaison vertical, révélé au fur et à mesure des étapes.
    for i in range(1, len(steps)):
        a = ease((lt - 0.6 - i * 0.45) / 0.3)
        if a > 0:
            lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
            ld = ImageDraw.Draw(lay)
            ld.line((MX + 80, centers[i - 1] + 40, MX + 80, centers[i] - 40), fill=BLUE, width=6)
            with_alpha(im, lay, a)

    yy = y + 100
    for i, (t, s) in enumerate(steps):
        a = ease((lt - 0.6 - i * 0.45) / 0.3)
        if a > 0:
            lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
            card(lay, (MX, yy, MX + MW, yy + 190), radius=28)
            ld = ImageDraw.Draw(lay)
            num_icon(ld, MX + 80, yy + 95, 40, i + 1, bg=BLUE, fg=WHITE)
            ld.text((MX + 160, yy + 55), t, font=font("Bold", 38), fill=INK, anchor="lm")
            text_block(ld, (MX + 160, yy + 95), s, font("Medium", 28), GREY, 680, lh=1.3)
            with_alpha(im, lay, a)
        yy += 215
    return im


def reel_connecteur():
    return [(6.0, c_hook), (8.5, c_badges), (7.5, c_setup), (8.0, cta_scene)]


# ========================= VIDÉO 2 : L'APPLI =========================
def a_hook(lt, dur):
    im = BN()
    header(im)
    y = fade_text(im, (MX, 340), "Vos photos de chantier", font("ExtraBold", 92), WHITE, MW, lt / 0.3, lh=1.1)
    y = fade_text(im, (MX, y + 20), "deviennent des posts TikTok.", font("ExtraBold", 92), YEL, MW, (lt - 0.45) / 0.3, lh=1.1, hl={"TikTok."})
    # mini téléphone avec carrousel qui défile
    t = ease((lt - 1.0) / 0.35)
    if t > 0:
        px, py, pw, ph = (W - 420) // 2, y + 90, 420, 560
        lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
        ecran = phone(lay, px, py, pw, ph)
        ld = ImageDraw.Draw(lay)
        ld.rectangle(ecran, fill=(230, 236, 246))
        ld.rectangle((ecran[0], ecran[1], ecran[2], ecran[1] + 70), fill=(190, 200, 220))
        lbl = "Chantier terminé"
        lblf = font("Bold", 24)
        tw = ld.textlength(lbl, font=lblf)
        icon_r = 16
        cxm = (ecran[0] + ecran[2]) / 2
        cym = ecran[1] + 35
        total_w = tw + icon_r * 2 + 12
        sx = cxm - total_w / 2
        photo_icon(ld, sx + icon_r, cym, icon_r, col=NAVY)
        ld.text((sx + icon_r * 2 + 12, cym), lbl, font=lblf, fill=NAVY, anchor="lm")
        ld.text(((ecran[0] + ecran[2]) / 2, ecran[1] + 160), "Terrasse résine EPDM", font=font("ExtraBold", 36), fill=INK, anchor="mm")
        ld.text(((ecran[0] + ecran[2]) / 2, ecran[1] + 210), "Brech (56) · 2 jours", font=font("Medium", 26), fill=GREY, anchor="mm")
        for i in range(5):
            cx = ecran[0] + 40 + i * 20
            ld.ellipse((cx - 6, ecran[3] - 40, cx + 6, ecran[3] - 28), fill=YEL if i == 0 else (200, 206, 220))
        with_alpha(im, lay, t)
    return im


def b_steps(lt, dur):
    im = BL()
    header(im, dark=False)
    y = fade_text(im, (MX, 280), "En moins d'une minute.", font("ExtraBold", 84), INK, MW, lt / 0.3)
    steps = [
        ("Collez votre site", "ou décrivez votre activité en une phrase."),
        ("Ajoutez vos photos", "jusqu'à 5, directement depuis le chantier."),
        ("L'IA écrit le carrousel", "5 diapos, légende et hashtags, prêts à poster."),
    ]
    yy = y + 80
    for i, (t, s) in enumerate(steps):
        a = ease((lt - 0.5 - i * 0.5) / 0.3)
        if a > 0:
            lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
            card(lay, (MX, yy, MX + MW, yy + 210), radius=28)
            ld = ImageDraw.Draw(lay)
            num_icon(ld, MX + 85, yy + 105, 42, i + 1)
            ld.text((MX + 170, yy + 60), t, font=font("Bold", 40), fill=INK, anchor="lm")
            text_block(ld, (MX + 170, yy + 105), s, font("Medium", 30), GREY, 700, lh=1.3)
            with_alpha(im, lay, a)
        yy += 235
    return im


def b_photos(lt, dur):
    im = BN()
    header(im)
    y = fade_text(im, (MX, 330), "Vos photos ne quittent", font("ExtraBold", 86), WHITE, MW, lt / 0.3, lh=1.1)
    y = fade_text(im, (MX, y + 10), "jamais votre téléphone.", font("ExtraBold", 86), YEL, MW, (lt - 0.35) / 0.3, lh=1.1)
    t = ease((lt - 0.8) / 0.35)
    if t > 0:
        lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
        card(lay, (MX, y + 90, MX + MW, y + 90 + 300), radius=28)
        ld = ImageDraw.Draw(lay)
        check_icon(ld, MX + 90, y + 90 + 90, 34)
        ld.text((MX + 160, y + 90 + 60), "Diapos dessinées", font=font("Bold", 36), fill=INK, anchor="lm")
        text_block(ld, (MX + 160, y + 90 + 100), "dans votre navigateur", font("Medium", 28), GREY, 650, lh=1.3)
        check_icon(ld, MX + 90, y + 90 + 210, 34)
        ld.text((MX + 160, y + 90 + 180), "Seul le texte", font=font("Bold", 36), fill=INK, anchor="lm")
        text_block(ld, (MX + 160, y + 90 + 220), "est envoyé à l'IA", font("Medium", 28), GREY, 650, lh=1.3)
        with_alpha(im, lay, t)
    fade_text(im, (MX, y + 440), "Connexion par lien mail,\nsans mot de passe.", font("SemiBold", 34), LIGHT, MW, (lt - 1.6) / 0.4, lh=1.3)
    return im


def reel_appli():
    return [(6.5, a_hook), (8.0, b_steps), (7.5, b_photos), (8.0, cta_scene)]


def stills(name, scenes):
    for i, (dur, fn) in enumerate(scenes):
        fn(dur, dur).convert("RGB").save(f"{OUT}/chk_{name}_{i}.jpg", quality=80)
        if i == 0:
            fn(1.0, dur).convert("RGB").save(f"{OUT}/chk_{name}_0early.jpg", quality=80)


if __name__ == "__main__":
    stills("connecteur", reel_connecteur())
    stills("appli", reel_appli())
    if MODE == "all":
        render(f"{OUT}/skyeco-posts_connecteur.mp4", reel_connecteur())
        render(f"{OUT}/skyeco-posts_appli.mp4", reel_appli())
