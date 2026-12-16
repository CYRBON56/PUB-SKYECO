"""Avis Pro — contenus de la session du 16/12/2026. Cible : petits commerces et TPE.
Usage : python3 s2026_12_16.py <dossier_sortie> [stills|all]
- R4 reel « quiz : réponse A ou B ? » (29/12)
- P4 carrousel « 4 points à vérifier avant 2027 » (30/12)
Exemples d'avis volontairement fictifs et marqués « EXEMPLE ».
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
from s2026_12_02 import cta, X0, CW, W, H

OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/ap"
MODE = sys.argv[2] if len(sys.argv) > 2 else "stills"
os.makedirs(OUT, exist_ok=True)
D = "2026-12-16"

NEG = "Longue attente en caisse et personne ne m'a saluée. Dommage."
RA = "C'était samedi, nous étions débordés. Il fallait patienter comme tout le monde."
RB = ("Merci de nous l'avoir dit. Désolés pour l'attente et pour cet accueil. "
      "Nous serons heureux de vous revoir.")


def s1(t, T):
    im = bg_dark(W, H)
    d = ImageDraw.Draw(im)
    brand(im, X0, 200, 40)
    text_block(d, (X0, 440), "Commerçants :", font("Bold", 56), OR, CW)
    text_block(d, (X0, 540), "Un avis 2 étoiles.\nVous répondez\nA ou B\u00a0?", font("ExtraBold", 96), WHITE, CW, lh=1.14, hl={"A", "B\u00a0"})
    def st(lay, oy):
        stars(ImageDraw.Draw(lay), X0, 1150 + oy, 50, 2, off=(90, 120, 140), gap=125)
    slide_in(im, st, (t - 0.3) / 0.5)
    return im


def s2(t, T):
    im = bg_light(W, H)
    d = ImageDraw.Draw(im)
    brand(im, X0, 160, 36, dark=False)
    text_block(d, (X0, 280), "L'avis, sur votre fiche Google :", font("ExtraBold", 62), BLEU, CW, lh=1.12)
    def rc(lay, oy):
        review_card(lay, X0, 560 + oy, CW, 2, NEG, who="Cliente (exemple)", fs=44)
    slide_in(im, rc, t / 0.4)
    def q(lay, oy):
        text_block(ImageDraw.Draw(lay), (X0, 1160 + oy), "Que répondez-vous ?", font("Bold", 56), GRIS, CW)
    slide_in(im, q, (t - 1.2) / 0.5)
    return im


def s3(t, T):
    im = bg_light(W, H)
    d = ImageDraw.Draw(im)
    brand(im, X0, 160, 36, dark=False)
    text_block(d, (X0, 260), "A ou B ?", font("ExtraBold", 90), BLEU, CW)
    def a(lay, oy):
        reply_card(lay, X0, 450 + oy, CW, RA, title="Réponse A", fs=42)
    slide_in(im, a, t / 0.4)
    def b(lay, oy):
        reply_card(lay, X0, 880 + oy, CW, RB, title="Réponse B", fs=42)
    slide_in(im, b, (t - 1.2) / 0.4)
    return im


def s4(t, T):
    im = bg_light(W, H)
    d = ImageDraw.Draw(im)
    brand(im, X0, 160, 36, dark=False)
    check_icon(d, X0 + 50, 330, 50)
    d.text((X0 + 130, 330), "La B.", font=font("ExtraBold", 96), fill=VERT, anchor="lm")
    yb = reply_card(im, X0, 450, CW, RB, title="Réponse B (exemple)", fs=42)
    items = ["Elle reconnaît le ressenti", "Elle ne se justifie pas", "Elle donne envie de revenir"]
    for i, s in enumerate(items):
        def it(lay, oy, s=s, i=i):
            ld = ImageDraw.Draw(lay)
            y = yb + 80 + i * 130 + oy
            check_icon(ld, X0 + 32, y + 26, 30)
            ld.text((X0 + 90, y + 26), s, font=font("Bold", 46), fill=BLEU, anchor="lm")
        slide_in(im, it, (t - 0.3 - i * 0.4) / 0.4)
    assert yb + 80 + 3 * 130 < 1550
    return im


def s5(t, T):
    return cta(t, T, sub="Pas le temps de répondre ?\nOn le fait pour vous.")


R4 = [(2.6, s1), (2.8, s2), (4.8, s3), (3.2, s4), (3.0, s5)]

PW, PH = 1080, 1350


def p_cover():
    im = bg_dark(PW, PH)
    d = ImageDraw.Draw(im)
    brand(im, 80, 90, 40)
    stars(d, 80, 260, 34, 5, gap=84)
    y = text_block(d, (80, 390), "Commerçants : votre fiche Google est-elle prête pour 2027 ?", font("ExtraBold", 90), WHITE, 920, lh=1.08, hl={"2027"})
    text_block(d, (80, y + 40), "4 points à vérifier avant le 31 décembre.", font("SemiBold", 46), (190, 215, 230), 900)
    pill(d, (80, 1200), "Glissez →", font("Bold", 34), VERT, WHITE)
    assert y + 160 < 1190
    return im


def p_list():
    im = bg_light(PW, PH)
    d = ImageDraw.Draw(im)
    brand(im, 80, 70, 34, dark=False)
    y = text_block(d, (80, 150), "La check-list de fin d'année", font("ExtraBold", 58), BLEU, 920, lh=1.1) + 30
    rules = [("1", "Avis sans réponse", "Répondez aussi aux avis positifs, pas seulement aux critiques."),
             ("2", "Horaires", "Fêtes, inventaire, congés : sont-ils à jour ?"),
             ("3", "Photos", "Elles montrent votre commerce tel qu'il est aujourd'hui ?"),
             ("4", "Demandes d'avis", "Invitez tous vos clients à en laisser un, pas seulement les plus contents.")]
    for n, t1, t2 in rules:
        ft = font("Medium", 34)
        ls = wrap(d, t2, ft, 920 - 150)
        h = 50 + 56 + len(ls) * 44 + 20
        card(im, (80, y, 1000, y + h), 28)
        d = ImageDraw.Draw(im)
        d.ellipse((115, y + 36, 175, y + 96), fill=VERT)
        d.text((145, y + 66), n, font=font("ExtraBold", 36), fill=WHITE, anchor="mm")
        d.text((200, y + 66), t1, font=font("ExtraBold", 40), fill=BLEU, anchor="lm")
        for i, l in enumerate(ls):
            d.text((200, y + 108 + i * 44), l, font=ft, fill=INK)
        y += h + 24
    assert y < PH - 20, y
    return im


def p_cta():
    im = bg_dark(PW, PH)
    d = ImageDraw.Draw(im)
    brand(im, 80, 90, 40)
    y = text_block(d, (80, 260), "Pas le temps entre deux clients ?", font("ExtraBold", 80), WHITE, 920, lh=1.1)
    y = text_block(d, (80, y + 30), "Avis Pro répond à vos avis Google à votre place, dans votre ton. Les avis de 3 étoiles ou moins vous sont soumis par SMS avant publication.",
                   font("Medium", 40), (200, 222, 235), 920, lh=1.3)
    d.rounded_rectangle((80, y + 60, 1000, y + 200), 70, fill=VERT)
    d.text((540, y + 130), "skyeco.fr/avis-pro", font=font("ExtraBold", 60), fill=WHITE, anchor="mm")
    text_block(d, (80, y + 250), "Audit gratuit de votre fiche en 48 h", font("Bold", 40), OR, 920, align="center")
    assert y + 300 < PH - 40
    return im


if __name__ == "__main__":
    ctl = os.path.join(OUT, "ctl")
    os.makedirs(ctl, exist_ok=True)
    for i, f in enumerate([p_cover, p_list, p_cta], 1):
        f().convert("RGB").save(f"{OUT}/{D}_ap_checklist-2027_{i}.jpg", quality=92)
    stills(R4, f"{ctl}/r4", [0.2, 1.8, 4.6, 9.5, 12.5, 15.5])
    if MODE == "all":
        render(f"{OUT}/{D}_ap_reel_quiz-a-ou-b.mp4", R4)
    print("ok")
