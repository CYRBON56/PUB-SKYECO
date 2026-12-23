"""Avis Pro — contenus de la session du 23/12/2026. Cible : restaurants et hôtels.
Usage : python3 s2026_12_23.py <dossier_sortie> [stills|all]
- R5 reel « avant de réserver, ils lisent quoi ? » (05/01)
- P5 carrousel « avis positif, mitigé, négatif : une réponse pour chacun » (07/01)
Exemples d'avis volontairement fictifs et marqués « EXEMPLE ».
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
from s2026_12_02 import cta, X0, CW, W, H

OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/ap"
MODE = sys.argv[2] if len(sys.argv) > 2 else "stills"
os.makedirs(OUT, exist_ok=True)
D = "2026-12-23"

HOTEL_NEG = "Chambre agréable, mais longue attente à l'arrivée et petit-déjeuner tiède."
HOTEL_REP = ("Bonjour, merci pour votre retour. Nous sommes désolés pour l'attente à l'arrivée "
             "et pour ce petit-déjeuner tiède. Nous en tenons compte et serions heureux de vous accueillir à nouveau.")


def r5_s1(t, T):
    im = bg_dark(W, H)
    d = ImageDraw.Draw(im)
    brand(im, X0, 200, 40)
    def a(lay, oy):
        text_block(ImageDraw.Draw(lay), (X0, 500 + oy), "Avant de réserver une table ou une chambre…", font("ExtraBold", 84), WHITE, CW, lh=1.12, hl={"table", "chambre…"})
    slide_in(im, a, (t - 0.1) / 0.5)
    def b(lay, oy):
        text_block(ImageDraw.Draw(lay), (X0, 1100 + oy), "vos clients lisent quoi ?", font("ExtraBold", 74), OR, CW, lh=1.12)
    slide_in(im, b, (t - 1.1) / 0.5)
    return im


def r5_s2(t, T):
    im = bg_light(W, H)
    d = ImageDraw.Draw(im)
    brand(im, X0, 160, 36, dark=False)
    text_block(d, (X0, 270), "Ils regardent :", font("ExtraBold", 66), BLEU, CW, lh=1.12)
    items = [("1", "La note de la fiche Google", False), ("2", "Les avis récents", False), ("3", "Vos réponses", True)]
    for i, (n, s, hi) in enumerate(items):
        def it(lay, oy, n=n, s=s, hi=hi, i=i):
            ld = ImageDraw.Draw(lay)
            y = 560 + i * 250 + oy
            card(lay, (X0, y, X0 + CW, y + 190), 32)
            ld = ImageDraw.Draw(lay)
            ld.ellipse((X0 + 36, y + 45, X0 + 136, y + 145), fill=VERT if hi else BLEU)
            ld.text((X0 + 86, y + 95), n, font=font("ExtraBold", 56), fill=WHITE, anchor="mm")
            ld.text((X0 + 175, y + 95), s, font=font("ExtraBold", 46), fill=VERT if hi else BLEU, anchor="lm")
        slide_in(im, it, (t - 0.3 - i * 0.6) / 0.4)
    assert 560 + 2 * 250 + 190 < 1550
    return im


def r5_s3(t, T):
    im = bg_light(W, H)
    d = ImageDraw.Draw(im)
    brand(im, X0, 160, 36, dark=False)
    text_block(d, (X0, 260), "Une réponse calme rassure tout le monde.", font("ExtraBold", 58), BLEU, CW, lh=1.12)
    def rc(lay, oy):
        review_card(lay, X0, 440 + oy, CW, 3, HOTEL_NEG, who="Client (exemple)", fs=36)
    slide_in(im, rc, t / 0.4)
    def rp(lay, oy):
        yb = reply_card(lay, X0, 880 + oy, CW, HOTEL_REP, title="Réponse (exemple)", fs=34)
        assert yb < 1550 + 60, yb
    slide_in(im, rp, (t - 1.2) / 0.5)
    return im


def r5_s4(t, T):
    im = bg_light(W, H)
    d = ImageDraw.Draw(im)
    brand(im, X0, 160, 36, dark=False)
    text_block(d, (X0, 330), "Soignée.\nRapide.\nÀ chaque avis.", font("ExtraBold", 100), BLEU, CW, lh=1.12, hl={"Soignée.", "Rapide."}, hlfill=VERT)
    def sub(lay, oy):
        text_block(ImageDraw.Draw(lay), (X0, 900 + oy), "Les avis de 3 étoiles ou moins vous sont soumis par SMS avant publication.", font("SemiBold", 48), GRIS, CW, lh=1.25)
    slide_in(im, sub, (t - 0.9) / 0.5)
    return im


def r5_s5(t, T):
    return cta(t, T, sub="Pas le temps entre deux services ?\nOn répond pour vous.")


R5 = [(2.8, r5_s1), (3.6, r5_s2), (4.4, r5_s3), (3.0, r5_s4), (3.0, r5_s5)]

PW, PH = 1080, 1350


def p_cover():
    im = bg_dark(PW, PH)
    d = ImageDraw.Draw(im)
    brand(im, 80, 90, 40)
    stars(d, 80, 260, 34, 5, gap=84)
    y = text_block(d, (80, 390), "Avis positif, mitigé, négatif : une réponse pour chacun", font("ExtraBold", 88), WHITE, 920, lh=1.08, hl={"positif,", "mitigé,", "négatif"})
    text_block(d, (80, y + 40), "Restaurants et hôtels : 2 exemples.", font("SemiBold", 46), (190, 215, 230), 900)
    pill(d, (80, 1200), "Glissez →", font("Bold", 34), VERT, WHITE)
    assert y + 160 < 1190, y
    return im


def p_ex(n, tit, review, who, rep, rtitle, note):
    im = bg_light(PW, PH)
    d = ImageDraw.Draw(im)
    brand(im, 80, 70, 34, dark=False)
    y = text_block(d, (80, 150), tit, font("ExtraBold", 60), BLEU, 920, lh=1.1) + 40
    y = review_card(im, 80, y, 920, n, review, who=who, fs=42) + 40
    y = reply_card(im, 80, y, 920, rep, title=rtitle, fs=40) + 40
    d = ImageDraw.Draw(im)
    text_block(d, (80, y), note, font("SemiBold", 42), GRIS, 920, lh=1.25)
    assert y + 100 < PH - 20, y
    return im


def p_pos():
    return p_ex(5, "L'avis positif : on remercie, pour de vrai", "Dîner délicieux, service souriant. Merci à toute l'équipe !", "Cliente (exemple)",
                "Merci beaucoup pour ce joli message ! Nous sommes ravis que le dîner vous ait plu. Au plaisir de vous revoir à notre table.",
                "Réponse (exemple)", "Répondre aussi aux avis positifs : ça se voit.")


def p_neg():
    return p_ex(3, "L'avis mitigé : on reconnaît, sans se justifier", HOTEL_NEG, "Client (exemple)", HOTEL_REP, "Réponse (exemple)",
                "3 étoiles ou moins : vous validez par SMS.")


def p_cta():
    im = bg_dark(PW, PH)
    d = ImageDraw.Draw(im)
    brand(im, 80, 90, 40)
    y = text_block(d, (80, 260), "Pas le temps entre deux services ?", font("ExtraBold", 80), WHITE, 920, lh=1.1)
    y = text_block(d, (80, y + 30), "Avis Pro répond à vos avis Google à votre place, dans votre ton. Et chaque mois, un bilan clair par mail.",
                   font("Medium", 40), (200, 222, 235), 920, lh=1.3)
    d.rounded_rectangle((80, y + 60, 1000, y + 200), 70, fill=VERT)
    d.text((540, y + 130), "skyeco.fr/avis-pro", font=font("ExtraBold", 60), fill=WHITE, anchor="mm")
    text_block(d, (80, y + 250), "Audit gratuit de votre fiche en 48 h", font("Bold", 40), OR, 920, align="center")
    assert y + 300 < PH - 40
    return im


if __name__ == "__main__":
    ctl = os.path.join(OUT, "ctl")
    os.makedirs(ctl, exist_ok=True)
    for i, f in enumerate([p_cover, p_pos, p_neg, p_cta], 1):
        f().convert("RGB").save(f"{OUT}/{D}_ap_avis-3-types_{i}.jpg", quality=92)
    stills(R5, f"{ctl}/r5", [0.3, 1.8, 4.0, 6.0, 9.0, 11.0, 13.5, 15.5])
    if MODE == "all":
        render(f"{OUT}/{D}_ap_reel_avant-de-reserver.mp4", R5)
    print("ok")
