"""Session du 29/12/2026 : reel « devis signé, et après ? » (06/01), reel « 20 ans d'artisan » (11/01), carrousel « Starter 89 € : ce qui est inclus » (13/01).
Sources : uniquement public/mon-assistant-pro/index.html.
Usage : python3 s2026_12_29.py <out_dir> [stills|all]"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from s2026_12_08 import *
import s2026_12_08 as base
PRE = "2026-12-29"


# ---------- Reel 1 : devis signé, et après ? ----------
def e_hook(lt, dur):
    im = BN(); header(im)
    y = fade_text(im, (MX, 400), "Le client a signé.", font("ExtraBold", 118), WHITE, MW, 0.5 + lt / 0.3, hl={"signé."})
    y = fade_text(im, (MX, y + 40), "Et la facture d'acompte ?", font("ExtraBold", 92), YEL, MW, 0.5 + (lt - 0.3) / 0.3)
    fade_text(im, (MX, y + 50), "Vous y pensez… un soir, tard.", font("SemiBold", 52), LIGHT, MW, (lt - 1.2) / 0.4)
    return im


def e_flow(lt, dur):
    im = BL(); header(im, dark=False)
    y = fade_text(im, (MX, 330), "Devis signé ? Elle prépare la suite.", font("ExtraBold", 80), INK, MW, lt / 0.3)
    rows = [("1", "Facture d'acompte"), ("2", "Facture finale"), ("3", "Envoi au client")]
    yy = y + 60
    for i, (n, r) in enumerate(rows):
        t = ease((lt - 0.5 - i * 0.7) / 0.3)
        if t > 0:
            lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
            card(lay, (MX, yy, MX + MW, yy + 170), radius=30)
            ld = ImageDraw.Draw(lay)
            num_icon(ld, MX + 80, yy + 85, 42, n)
            ld.text((MX + 155, yy + 85), r, font=font("Bold", 46), fill=INK, anchor="lm")
            with_alpha(im, lay, t)
        yy += 200
    return im


def e_valid(lt, dur):
    im = BN(); header(im)
    y = fade_text(im, (MX, 420), "Vous validez", font("ExtraBold", 120), WHITE, MW, lt / 0.3)
    y = fade_text(im, (MX, y + 10), "d'un clic.", font("ExtraBold", 120), YEL, MW, (lt - 0.3) / 0.3)
    fade_text(im, (MX, y + 60), "Depuis votre téléphone, même sur le chantier.", font("SemiBold", 52), LIGHT, MW, (lt - 1.2) / 0.4)
    return im


def reel_e():
    return [(3.0, e_hook), (4.4, e_flow), (3.6, e_valid), (3.4, cta_scene)]


# ---------- Reel 2 : 20 ans d'artisan ----------
def f_hook(lt, dur):
    im = BN(); header(im)
    y = fade_text(im, (MX, 380), "20 ans d'artisan.", font("ExtraBold", 124), WHITE, MW, 0.5 + lt / 0.3, hl={"artisan."})
    fade_text(im, (MX, y + 50), "Voilà pourquoi j'ai créé Skyeco.", font("Bold", 62), YEL, MW, (lt - 0.5) / 0.4)
    return im


def f_you(lt, dur):
    im = BL(); header(im, dark=False)
    av = avatar(240)
    t = pop((lt - 0.1) / 0.5)
    s = max(1, int(240 * t))
    im.alpha_composite(av.resize((s, s), Image.LANCZOS), (MX + (240 - s) // 2, 340 + (240 - s) // 2))
    d = ImageDraw.Draw(im)
    d.text((MX + 280, 430), "Cyrille Bon", font=font("ExtraBold", 54), fill=INK, anchor="lm")
    d.text((MX + 280, 500), "Dirigeant de Skyeco", font=font("Medium", 38), fill=GREY, anchor="lm")
    y = fade_text(im, (MX, 700), "Une assistante IA « faite à votre façon ».", font("ExtraBold", 80), INK, MW, (lt - 0.5) / 0.4, hl={"façon"}, hlfill=NAVY)
    fade_text(im, (MX, y + 40), "C'est vous qui la formez.", font("Bold", 56), NAVY, MW, (lt - 1.3) / 0.4)
    return im


def f_grow(lt, dur):
    im = BN(); header(im)
    y = fade_text(im, (MX, 400), "Elle commence comme une simple employée.", font("ExtraBold", 86), WHITE, MW, lt / 0.35)
    y = fade_text(im, (MX, y + 50), "Et devient vite", font("SemiBold", 56), LIGHT, MW, (lt - 1.2) / 0.4)
    fade_text(im, (MX, y + 10), "votre bras droit.", font("ExtraBold", 110), YEL, MW, (lt - 1.6) / 0.4)
    return im


def reel_f():
    return [(3.0, f_hook), (4.2, f_you), (4.0, f_grow), (3.4, cta_scene)]


# ---------- Carrousel : Starter 89 € ----------
def starter():
    n = f"{PRE}_starter-inclus"
    im = bg_navy(PW, PH); d = ImageDraw.Draw(im)
    brand_row(im, 80, 80, 64)
    pill(d, (80, 300), "FORFAIT STARTER", font("Bold", 30), YEL, NAVY)
    y = text_block(d, (80, 410), "89 € HT par mois. Ce qui est déjà inclus.", font("ExtraBold", 92), WHITE, 920, lh=1.08, hl={"inclus."})
    text_block(d, (80, y + 40), "Avant même de payer : 7 jours d'essai gratuit.", font("ExtraBold", 50), YEL, 920)
    pill(d, (80, PH - 200), "Glissez  →", font("Bold", 34), WHITE, NAVY)
    d.text((PW - 80, PH - 80), "1/4", font=font("Medium", 26), fill=LIGHT, anchor="rm")
    save(im, f"{n}_1")

    def checklist(title, items, page, name):
        im = bg_light(PW, PH); d = ImageDraw.Draw(im)
        brand_row(im, 80, 80, 56, color=NAVY)
        text_block(d, (80, 190), title, font("ExtraBold", 66), INK, 920)
        yy = 330
        for it in items:
            card(im, (80, yy, PW - 80, yy + 190), radius=28)
            d = ImageDraw.Draw(im)
            check_icon(d, 150, yy + 95, 36)
            f = font("Bold", 40)
            k = len(wrap(d, it, f, 720))
            text_block(d, (225, yy + 95 - k * 26), it, f, INK, 720, lh=1.3)
            yy += 220
        footer(im, dark=False, page=page)
        save(im, f"{n}_{name}")

    checklist("Au téléphone", ["Elle répond à vos appels, 24 h/24", "Elle trie : clients, proches, fournisseurs", "Elle remercie et bloque les démarcheurs", "Compte rendu par SMS, avec un créneau de rappel"], "2/4", 2)
    checklist("Au bureau", ["Synthèse de vos mails chaque matin", "Devis dictés à la voix", "Factures et acomptes dès qu'un devis est signé", "Rangement dans Google Drive ou Dropbox"], "3/4", 3)
    cta_post(f"{n}_4", "4/4")


if __name__ == "__main__":
    starter()
    stills("e", reel_e())
    stills("f", reel_f())
    if base.MODE == "all":
        render(f"{OUT}/{PRE}_reel_devis-signe.mp4", reel_e())
        render(f"{OUT}/{PRE}_reel_20-ans-artisan.mp4", reel_f())
