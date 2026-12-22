"""Session du 22/12/2026 : reel « démarcheurs bloqués » (04/01) + carrousel « combien ça coûte vs SMIC » (31/12).
Usage : python3 s2026_12_22.py <out_dir> [stills|all]"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from s2026_12_08 import *
import s2026_12_08 as base
PRE = "2026-12-22"


def d_hook(lt, dur):
    im = BN(); header(im)
    y = fade_text(im, (MX, 400), "Un démarcheur appelle.", font("ExtraBold", 112), WHITE, MW, 0.5 + lt / 0.3, hl={"démarcheur"})
    y = fade_text(im, (MX, y + 40), "Encore.", font("ExtraBold", 130), YEL, MW, 0.5 + (lt - 0.3) / 0.3)
    fade_text(im, (MX, y + 50), "Et vous êtes sur le chantier.", font("SemiBold", 52), LIGHT, MW, (lt - 1.2) / 0.4)
    return im


def d_calls(lt, dur):
    im = BL(); header(im, dark=False)
    y = fade_text(im, (MX, 330), "Elle décroche et elle trie.", font("ExtraBold", 88), INK, MW, lt / 0.3)
    rows = [("CLIENT", "Compte rendu par SMS", GREEN), ("PROCHE", "Reconnu comme proche", BLUE),
            ("FOURNISSEUR", "Reconnu comme fournisseur", ORANGE), ("DÉMARCHEUR", "Remercié et bloqué", RED)]
    yy = y + 60
    for i, (tag, r, col) in enumerate(rows):
        t = ease((lt - 0.5 - i * 0.6) / 0.3)
        if t > 0:
            lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
            card(lay, (MX, yy, MX + MW, yy + 190), radius=30)
            ld = ImageDraw.Draw(lay)
            pill(ld, (MX + 40, yy + 28), tag, font("Bold", 26), col, WHITE, padx=22, pady=10)
            ld.text((MX + 40, yy + 125), r, font=font("Bold", 42), fill=INK, anchor="lm")
            with_alpha(im, lay, t)
        yy += 220
    return im


def d_sms(lt, dur):
    im = BL(); header(im, dark=False)
    y = fade_text(im, (MX, 340), "Et vous recevez tout par SMS.", font("ExtraBold", 84), INK, MW, lt / 0.35)
    t = ease((lt - 0.4) / 0.45)
    lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
    x0, y0 = MX, y + 60 + 80 * (1 - t)
    card(lay, (x0, y0, x0 + MW, y0 + 520), radius=36)
    ld = ImageDraw.Draw(lay)
    ld.rounded_rectangle((x0, y0, x0 + MW, y0 + 110), 36, fill=NAVY)
    ld.rectangle((x0, y0 + 70, x0 + MW, y0 + 110), fill=NAVY)
    lay.alpha_composite(logo(64), (int(x0 + 30), int(y0 + 23)))
    ld.text((x0 + 115, y0 + 55), "Compte rendu d'appel", font=font("Bold", 40), fill=WHITE, anchor="lm")
    rows = [("Appelant", "M. Durand"), ("Demande", "Devis salle de bain"), ("Rappel", "Demain, 17 h 30")]
    yy = y0 + 150
    for i, (k, v) in enumerate(rows):
        if ease((lt - 0.9 - i * 0.3) / 0.3) > 0:
            ld.text((x0 + 40, yy), k, font=font("Medium", 32), fill=GREY)
            ld.text((x0 + 300, yy), v, font=font("Bold", 36), fill=INK)
        yy += 95
    ld.text((x0 + 40, yy + 10), "Créneau pris dans votre agenda Google", font=font("SemiBold", 30), fill=GREEN)
    with_alpha(im, lay, t)
    fade_text(im, (MX, y0 + 600), "Vous gardez votre journée. Elle garde le téléphone.", font("SemiBold", 46), NAVY, MW, (lt - 2.2) / 0.4)
    return im


def reel_d():
    return [(3.0, d_hook), (4.6, d_calls), (4.0, d_sms), (3.4, cta_scene)]


def cout():
    n = f"{PRE}_cout-smic"
    im = bg_navy(PW, PH); d = ImageDraw.Draw(im)
    brand_row(im, 80, 80, 64)
    pill(d, (80, 300), "COMBIEN ÇA COÛTE ?", font("Bold", 30), YEL, NAVY)
    y = text_block(d, (80, 410), "Moins d'1 jour de travail d'un salarié au SMIC.", font("ExtraBold", 90), WHITE, 920, lh=1.08, hl={"SMIC."})
    text_block(d, (80, y + 40), "Pour tout un mois d'assistante.", font("ExtraBold", 54), YEL, 920)
    pill(d, (80, PH - 200), "Glissez  →", font("Bold", 34), WHITE, NAVY)
    d.text((PW - 80, PH - 80), "1/3", font=font("Medium", 26), fill=LIGHT, anchor="rm")
    save(im, f"{n}_1")
    im = bg_light(PW, PH); d = ImageDraw.Draw(im)
    brand_row(im, 80, 80, 56, color=NAVY)
    text_block(d, (80, 190), "3 forfaits, HT par mois", font("ExtraBold", 66), INK, 920)
    items = [("Starter", "89 €", "moins d'1 jour de SMIC"), ("Pro", "159 €", "moins de 2 jours de SMIC"), ("Premium", "279 €", "moins de 3 jours de SMIC")]
    yy = 320
    for nm, pr, sub in items:
        card(im, (80, yy, PW - 80, yy + 250), radius=28)
        d = ImageDraw.Draw(im)
        d.rounded_rectangle((80, yy, 96, yy + 250), 8, fill=YEL)
        d.text((135, yy + 75), nm, font=font("ExtraBold", 52), fill=INK, anchor="lm")
        d.text((135, yy + 170), sub, font=font("Medium", 32), fill=GREY, anchor="lm")
        d.text((PW - 125, yy + 75), pr, font=font("ExtraBold", 66), fill=NAVY, anchor="rm")
        yy += 285
    text_block(d, (80, yy + 5), "Charges comprises, rapporté aux jours réellement travaillés.", font("Medium", 26), GREY, 920)
    footer(im, dark=False, page="2/3")
    save(im, f"{n}_2")
    cta_post(f"{n}_3", "3/3")


if __name__ == "__main__":
    cout()
    stills("d", reel_d())
    if base.MODE == "all":
        render(f"{OUT}/{PRE}_reel_demarcheurs.mp4", reel_d())
