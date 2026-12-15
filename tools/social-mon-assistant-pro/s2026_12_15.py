"""Session du 15/12/2026 : reel « Elle ne tiendra jamais une pelle » (24/12) + carrousel « 3 idées reçues » (28/12).
Usage : python3 s2026_12_15.py <out_dir> [stills|all]"""
import sys, os
sys.argv = [sys.argv[0]] + sys.argv[1:]
from s2026_12_08 import *
import s2026_12_08 as base
PRE = "2026-12-15"


def d_hook(lt, dur):
    im = BN(); header(im)
    f = font("ExtraBold", 112)
    y = fade_text(im, (MX, 400), "Elle ne tiendra jamais une pelle.", f, WHITE, MW, 0.5 + lt / 0.3, hl={"pelle."})
    fade_text(im, (MX, y + 50), "Et c'est très bien comme ça.", font("Bold", 56), YEL, MW, (lt - 1.0) / 0.4)
    return im


def d_list(lt, dur):
    im = BL(); header(im, dark=False)
    y = fade_text(im, (MX, 330), "Ce qu'elle fait à votre place", font("ExtraBold", 84), INK, MW, lt / 0.3)
    rows = ["Elle répond aux appels, 24 h/24", "Elle résume vos mails chaque matin", "Elle prépare vos devis dictés à la voix"]
    yy = y + 70
    for i, r in enumerate(rows):
        t = ease((lt - 0.5 - i * 0.7) / 0.3)
        if t > 0:
            lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
            card(lay, (MX, yy, MX + MW, yy + 180), radius=30)
            ld = ImageDraw.Draw(lay)
            check_icon(ld, MX + 70, yy + 90, 36)
            f = font("Bold", 40)
            n = len(wrap(ld, r, f, 690))
            text_block(ld, (MX + 135, yy + 90 - n * 26), r, f, INK, 690, lh=1.3)
            with_alpha(im, lay, t)
        yy += 210
    return im


def d_you(lt, dur):
    im = BN(); header(im)
    y = fade_text(im, (MX, 420), "Le chantier,", font("ExtraBold", 130), WHITE, MW, lt / 0.3)
    y = fade_text(im, (MX, y + 10), "c'est vous.", font("ExtraBold", 130), YEL, MW, (lt - 0.4) / 0.3)
    fade_text(im, (MX, y + 60), "Le soir, la paperasse, c'est elle.", font("SemiBold", 52), LIGHT, MW, (lt - 1.2) / 0.4)
    return im


def reel_d():
    return [(3.0, d_hook), (4.4, d_list), (3.4, d_you), (3.4, cta_scene)]


def idees():
    n = f"{PRE}_idees-recues"
    im = bg_navy(PW, PH); d = ImageDraw.Draw(im)
    brand_row(im, 80, 80, 64)
    pill(d, (80, 300), "IDÉES REÇUES", font("Bold", 30), YEL, NAVY)
    y = text_block(d, (80, 410), "L'IA, ce n'est pas pour les artisans ?", font("ExtraBold", 96), WHITE, 920, lh=1.08, hl={"artisans"})
    text_block(d, (80, y + 40), "3 idées reçues, 3 réponses.", font("ExtraBold", 54), YEL, 920)
    pill(d, (80, PH - 200), "Glissez  →", font("Bold", 34), WHITE, NAVY)
    d.text((PW - 80, PH - 80), "1/3", font=font("Medium", 26), fill=LIGHT, anchor="rm")
    save(im, f"{n}_1")
    im = bg_light(PW, PH); d = ImageDraw.Draw(im)
    brand_row(im, 80, 80, 56, color=NAVY)
    text_block(d, (80, 190), "Idée reçue, réalité", font("ExtraBold", 66), INK, 920)
    items = [("« Je ne suis pas à l'aise avec l'informatique. »", "Rien à installer. Vous lui parlez de votre métier, elle est opérationnelle en 15 minutes."),
             ("« Elle va envoyer n'importe quoi à mes clients. »", "Rien ne part sans votre accord. Vous validez d'un clic, même sur le chantier."),
             ("« Ça coûte forcément cher. »", "Dès 89 € HT par mois : moins d'1 jour de travail d'un salarié au SMIC.")]
    yy = 320
    for i, (m, r) in enumerate(items):
        card(im, (80, yy, PW - 80, yy + 265), radius=28)
        d = ImageDraw.Draw(im)
        d.rounded_rectangle((80, yy, 96, yy + 265), 8, fill=YEL)
        text_block(d, (130, yy + 30), m, font("Bold", 34), RED, 840, lh=1.2)
        text_block(d, (130, yy + 125), r, font("Medium", 31), INK, 840, lh=1.3)
        yy += 295
    footer(im, dark=False, page="2/3")
    save(im, f"{n}_2")
    cta_post(f"{n}_3", "3/3")


if __name__ == "__main__":
    idees()
    stills("d", reel_d())
    if base.MODE == "all":
        render(f"{OUT}/{PRE}_reel_chantier-cest-vous.mp4", reel_d())
