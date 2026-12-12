"""Corrections (nom, relances « bientôt ») et nouveautés du 08/12/2026 ; base : 01/12 (semaines du 03/12 et du 08/12).
(1) reel « appel manqué » + test : appelez le numéro de démo   -> 03/12
(2) carrousel « devis à la voix »                              -> 05/12
(3) reel « mails du soir / résumé du matin »                  -> 08/12
(4) carrousel « secrétaire à mi-temps vs assistant »           -> 14/12
Usage : python3 s2026_12_01.py <out_dir> [stills|all]
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *

OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/map/out"
MODE = sys.argv[2] if len(sys.argv) > 2 else "all"
os.makedirs(OUT, exist_ok=True)
PRE = "2026-12-08"
PHOTO = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../public/signature/cyrille-bon.jpg")
URL = "skyeco.fr/assistant-pro"
DEMO = "02 19 12 14 48"

# ======================= POSTS 1080x1350 =======================
PW, PH = 1080, 1350


def save(im, name):
    im.convert("RGB").save(f"{OUT}/{name}.jpg", quality=93)


def footer(im, dark=True, page=None):
    d = ImageDraw.Draw(im)
    d.text((80, PH - 80), URL, font=font("SemiBold", 28), fill=YEL if dark else NAVY, anchor="lm")
    if page:
        d.text((PW - 80, PH - 80), page, font=font("Medium", 26), fill=LIGHT if dark else GREY, anchor="rm")


def avatar(size):
    ph = Image.open(PHOTO).convert("RGB")
    s = min(ph.size)
    ph = ph.crop(((ph.width - s) // 2, 0, (ph.width - s) // 2 + s, s)).resize((size, size), Image.LANCZOS)
    m = Image.new("L", (size, size), 0)
    ImageDraw.Draw(m).ellipse((0, 0, size, size), fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(ph, (0, 0), m)
    return out


def cta_post(name, page):
    im = bg_navy(PW, PH)
    d = ImageDraw.Draw(im)
    im.alpha_composite(logo(150), ((PW - 150) // 2, 120))
    text_block(d, (80, 310), "L'Assistant Pro", font("ExtraBold", 72), WHITE, 920, align="center")
    text_block(d, (80, 405), "L'assistante IA des artisans, par Skyeco", font("Medium", 36), LIGHT, 920, align="center", lh=1.3)
    y = text_block(d, (80, 540), "7 jours d'essai gratuit", font("ExtraBold", 76), YEL, 920, align="center")
    text_block(d, (80, y + 6), "Sans carte bancaire · sans engagement", font("SemiBold", 36), WHITE, 920, align="center")
    bw, bh, by = 760, 116, 760
    d.rounded_rectangle(((PW - bw) / 2, by, (PW + bw) / 2, by + bh), bh / 2, fill=YEL)
    d.text((PW / 2, by + bh / 2), URL, font=font("ExtraBold", 44), fill=NAVY, anchor="mm")
    d.text((PW / 2, by + bh + 60), f"Ou testez-la au téléphone : {DEMO}", font=font("SemiBold", 34), fill=WHITE, anchor="mm")
    # signature Cyrille
    av = avatar(110)
    im.alpha_composite(av, (230, 1060))
    d.text((365, 1095), "Cyrille Bon", font=font("Bold", 34), fill=WHITE, anchor="lm")
    d.text((365, 1140), "Dirigeant de Skyeco, 20 ans d'artisan", font=font("Medium", 28), fill=LIGHT, anchor="lm")
    d.text((PW - 80, PH - 80), page, font=font("Medium", 26), fill=LIGHT, anchor="rm")
    save(im, name)


def devis():
    n = f"{PRE}_devis-voix"
    # 1 cover
    im = bg_navy(PW, PH)
    d = ImageDraw.Draw(im)
    brand_row(im, 80, 80, 64)
    pill(d, (80, 280), "DEVIS À LA VOIX", font("Bold", 28), YEL, NAVY)
    y = text_block(d, (80, 380), "Vous expliquez le chantier. Il fait le devis.", font("ExtraBold", 92), WHITE, 920, lh=1.08, hl={"devis."})
    y = text_block(d, (80, y + 36), "Depuis le chantier, sans ouvrir l'ordinateur le soir.", font("Medium", 40), LIGHT, 860, lh=1.3)
    # bulle vocale
    bx, by = 80, y + 70
    card(im, (bx, by, bx + 620, by + 130), radius=65)
    d = ImageDraw.Draw(im)
    d.ellipse((bx + 20, by + 20, bx + 110, by + 110), fill=YEL)
    mic_icon(d, bx + 65, by + 60, 26)
    for i in range(15):
        hh = 12 + 30 * abs(math.sin(i * 0.9))
        x = bx + 140 + i * 24
        d.rounded_rectangle((x, by + 65 - hh, x + 10, by + 65 + hh), 5, fill=NAVY)
    d.text((bx + 590, by + 65), "0:42", font=font("SemiBold", 28), fill=GREY, anchor="rm")
    pill(d, (80, PH - 200), "Glissez  →", font("Bold", 34), WHITE, NAVY)
    d.text((PW - 80, PH - 80), "1/4", font=font("Medium", 26), fill=LIGHT, anchor="rm")
    save(im, f"{n}_1")
    # 2 étapes
    im = bg_light(PW, PH)
    d = ImageDraw.Draw(im)
    brand_row(im, 80, 80, 56, color=NAVY)
    y = text_block(d, (80, 220), "Comment ça marche", font("ExtraBold", 72), INK, 920)
    steps = [("Vous expliquez à la voix", "Le client, les travaux, les quantités. Comme à un collègue."),
             ("Il retrouve le client", "Ou il crée sa fiche s'il est nouveau."),
             ("Il rédige le devis", "Et vous l'envoie à valider. Rien ne part sans votre accord.")]
    yy = y + 50
    for i, (t, s) in enumerate(steps):
        card(im, (80, yy, PW - 80, yy + 220), radius=28)
        d = ImageDraw.Draw(im)
        num_icon(d, 160, yy + 110, 44, i + 1)
        d.text((240, yy + 62), t, font=font("Bold", 40), fill=INK, anchor="lm")
        text_block(d, (240, yy + 105), s, font("Medium", 30), GREY, 700, lh=1.3)
        yy += 250
    footer(im, dark=False, page="2/4")
    save(im, f"{n}_2")
    # 3 et après
    im = bg_navy(PW, PH)
    d = ImageDraw.Draw(im)
    pill(d, (80, 80), "ET ENSUITE ?", font("Bold", 26), YEL, NAVY)
    y = text_block(d, (80, 170), "Le devis n'est que le début.", font("ExtraBold", 70), WHITE, 920, lh=1.1)
    items = [("Devis signé ?", "Il prépare la facture d'acompte, puis la facture finale."),
             ("Pas de réponse après 7 jours ?", "Il relance poliment le client, à votre place."),
             ("Votre logiciel ?", "Pennylane (conseillé), Evoliz, Axonaut, Sellsy… ou sa facturation intégrée.")]
    yy = y + 50
    for t, s in items:
        card(im, (80, yy, PW - 80, yy + 210), radius=28)
        d = ImageDraw.Draw(im)
        check_icon(d, 160, yy + 105, 40)
        d.text((235, yy + 62), t, font=font("Bold", 38), fill=INK, anchor="lm")
        text_block(d, (235, yy + 102), s, font("Medium", 29), GREY, 700, lh=1.3)
        yy += 235
    footer(im, dark=True, page="3/4")
    save(im, f"{n}_3")
    cta_post(f"{n}_4", "4/4")


def compare():
    n = f"{PRE}_secretaire"
    im = bg_light(PW, PH)
    d = ImageDraw.Draw(im)
    brand_row(im, 80, 80, 56, color=NAVY)
    y = text_block(d, (80, 210), "Une secrétaire à mi-temps, ou une assistante 24h/24 ?", font("ExtraBold", 66), INK, 920, lh=1.1, hl={"24h/24"}, hlfill=ORANGE)
    # carte gauche
    top = y + 50
    cw = 445
    for i, (title, price, unit, lines, dark) in enumerate([
        ("Secrétaire à mi-temps", "+ de 1 000 €", "par mois, charges comprises", ["20 h par semaine", "Absente le soir", "Absente le week-end"], False),
        ("L'Assistant Pro", "159 €", "HT par mois (forfait Pro)", ["Disponible 24h/24", "7 jours sur 7", "Sans congés"], True)]):
        x0 = 80 + i * (cw + 30)
        box = (x0, top, x0 + cw, top + 640)
        card(im, box, radius=32, fill=NAVY if dark else WHITE)
        d = ImageDraw.Draw(im)
        fg = WHITE if dark else INK
        sub = LIGHT if dark else GREY
        text_block(d, (x0 + 36, top + 40), title, font("Bold", 36), fg, cw - 72, lh=1.2)
        d.text((x0 + 36, top + 200), price, font=font("ExtraBold", 58 if not dark else 84), fill=YEL if dark else RED, anchor="ls")
        text_block(d, (x0 + 36, top + 225), unit, font("Medium", 27), sub, cw - 72, lh=1.25)
        yy = top + 340
        for ln in lines:
            if dark:
                check_icon(d, x0 + 60, yy + 22, 22)
            else:
                d.ellipse((x0 + 38, yy, x0 + 82, yy + 44), fill=(235, 237, 242))
                d.line((x0 + 50, yy + 12, x0 + 70, yy + 32), fill=GREY, width=5)
                d.line((x0 + 70, yy + 12, x0 + 50, yy + 32), fill=GREY, width=5)
            d.text((x0 + 100, yy + 22), ln, font=font("SemiBold", 31), fill=fg, anchor="lm")
            yy += 80
    text_block(d, (80, top + 690), "Devis, factures, mails, téléphone : c'est vous qui la formez.", font("SemiBold", 34), INK, 920, lh=1.3)
    footer(im, dark=False, page="1/2")
    save(im, f"{n}_1")
    cta_post(f"{n}_2", "2/2")


# ======================= REELS 1080x1920 =======================
W, H = 1080, 1920
_bn = bg_navy(W, H)
_bl = bg_light(W, H)
BN = lambda: _bn.copy()
BL = lambda: _bl.copy()
MX = 80          # marge gauche
MW = 860         # largeur utile (x <= 940)


def header(im, dark=True):
    brand_row(im, MX, 130, 68, color=WHITE if dark else NAVY)


def cta_scene(lt, dur):
    im = BN()
    d = ImageDraw.Draw(im)
    s = pop(lt / 0.6)
    size = max(1, int(220 * s))
    im.alpha_composite(logo(size), ((W - size) // 2, 300 + (220 - size) // 2))
    fade_text(im, (MX, 580), "L'Assistant Pro", font("ExtraBold", 80), WHITE, 920, (lt - 0.2) / 0.5, align="center")
    fade_text(im, (MX, 685), "L'assistante IA des artisans", font("Medium", 40), LIGHT, 920, (lt - 0.3) / 0.5, align="center")
    y = fade_text(im, (MX, 840), "7 jours gratuits", font("ExtraBold", 96), YEL, 920, (lt - 0.5) / 0.5, align="center")
    fade_text(im, (MX, y + 16), "Sans carte bancaire · sans engagement", font("SemiBold", 38), WHITE, 920, (lt - 0.7) / 0.5, align="center")
    lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
    ld = ImageDraw.Draw(lay)
    bw, bh, by = 820, 124, 1200
    pulse = 1 + 0.025 * math.sin(lt * 6) if lt > 1.2 else 1
    bw2, bh2 = bw * pulse, bh * pulse
    ld.rounded_rectangle(((W - bw2) / 2, by + (bh - bh2) / 2, (W + bw2) / 2, by + (bh + bh2) / 2), bh2 / 2, fill=YEL)
    ld.text((W / 2, by + bh / 2), URL, font=font("ExtraBold", 46), fill=NAVY, anchor="mm")
    with_alpha(im, lay, ease((lt - 0.9) / 0.4))
    fade_text(im, (MX, 1370), "Lien dans la bio", font("SemiBold", 36), LIGHT, 920, (lt - 1.1) / 0.4, align="center")
    return im


# ---------- Reel A : appel manqué ----------
def a_hook(lt, dur):
    im = BN()
    header(im)
    f = font("ExtraBold", 112)
    y = fade_text(im, (MX, 380), "Vous êtes sur le toit.", f, WHITE, MW, lt / 0.3) + 10
    y = fade_text(im, (MX, y), "Le téléphone sonne.", f, YEL, MW, (lt - 0.5) / 0.3)
    # carte appel entrant qui vibre
    t = ease((lt - 0.8) / 0.3)
    if t > 0:
        lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
        sh = 10 * math.sin(lt * 50) if lt > 1.1 else 0
        x0, y0 = MX + sh, y + 90
        card(lay, (x0, y0, x0 + MW, y0 + 220), radius=44, fill=(36, 40, 52))
        ld = ImageDraw.Draw(lay)
        ld.ellipse((x0 + 40, y0 + 50, x0 + 160, y0 + 170), fill=(70, 78, 98))
        ld.text((x0 + 100, y0 + 110), "?", font=font("Bold", 60), fill=WHITE, anchor="mm")
        ld.text((x0 + 190, y0 + 80), "Appel entrant", font=font("Medium", 32), fill=(170, 178, 195), anchor="lm")
        ld.text((x0 + 190, y0 + 135), "Nouveau client", font=font("Bold", 46), fill=WHITE, anchor="lm")
        ld.ellipse((x0 + MW - 150, y0 + 60, x0 + MW - 50, y0 + 160), fill=GREEN)
        ld.arc((x0 + MW - 128, y0 + 82, x0 + MW - 72, y0 + 138), 100, 260, fill=WHITE, width=12)
        with_alpha(im, lay, t)
    fade_text(im, (MX, 1280), "Impossible de décrocher.", font("Bold", 56), LIGHT, MW, (lt - 1.6) / 0.35)
    return im


def a_answer(lt, dur):
    im = BN()
    header(im)
    y = fade_text(im, (MX, 360), "Votre secrétaire répond à votre place.", font("ExtraBold", 92), WHITE, MW, lt / 0.35, hl={"répond"})
    # bulles de conversation
    msgs = [("« Bonjour, entreprise Martin, je vous écoute. »", True), ("« J'ai une fuite sous l'évier, vous pouvez passer ? »", False),
            ("« Je note tout et je transmets à M. Martin. »", True)]
    yy = y + 70
    for i, (m, me) in enumerate(msgs):
        t = ease((lt - 0.7 - i * 0.8) / 0.35)
        if t <= 0:
            continue
        lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
        ld = ImageDraw.Draw(lay)
        fm = font("SemiBold", 38)
        lines = wrap(ld, m, fm, 620)
        bh = 50 + len(lines) * 50
        bw = 700
        x0 = MX if me else 940 - bw
        ld.rounded_rectangle((x0, yy + 30 * (1 - t), x0 + bw, yy + bh + 30 * (1 - t)), 36, fill=YEL if me else WHITE)
        text_block(ld, (x0 + 40, yy + 25 + 30 * (1 - t)), m, fm, NAVY if me else INK, 620, lh=1.3)
        with_alpha(im, lay, t)
        yy += bh + 30
    return im


def a_dossier(lt, dur):
    im = BL()
    header(im, dark=False)
    y = fade_text(im, (MX, 340), "Et le dossier vous attend.", font("ExtraBold", 92), INK, MW, lt / 0.35)
    t = ease((lt - 0.4) / 0.45)
    lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
    x0, y0 = MX, y + 60 + 80 * (1 - t)
    card(lay, (x0, y0, x0 + MW, y0 + 560), radius=36)
    ld = ImageDraw.Draw(lay)
    ld.rounded_rectangle((x0, y0, x0 + MW, y0 + 110), 36, fill=NAVY)
    ld.rectangle((x0, y0 + 70, x0 + MW, y0 + 110), fill=NAVY)
    lay.alpha_composite(logo(64), (int(x0 + 30), int(y0 + 23)))
    ld.text((x0 + 115, y0 + 55), "Nouvelle demande", font=font("Bold", 40), fill=WHITE, anchor="lm")
    rows = [("Client", "M. Durand"), ("Demande", "Fuite sous l'évier"), ("Souhait", "Passage cette semaine"), ("À faire", "Le rappeler")]
    yy = y0 + 150
    for i, (k, v) in enumerate(rows):
        a = ease((lt - 0.9 - i * 0.3) / 0.3)
        if a > 0:
            ld.text((x0 + 40, yy), k, font=font("Medium", 32), fill=GREY)
            ld.text((x0 + 300, yy), v, font=font("Bold", 36), fill=INK)
        yy += 95
    with_alpha(im, lay, t)
    fade_text(im, (MX, y0 + 640), "Vous rappelez quand vous êtes redescendu.", font("SemiBold", 48), NAVY, MW, (lt - 2.2) / 0.4)
    return im


def a_test(lt, dur):
    im = BN()
    header(im)
    pl = Image.new("RGBA", im.size, (0, 0, 0, 0))
    pill(ImageDraw.Draw(pl), (MX, 330), "TESTEZ-LA EN VRAI", font("Bold", 34), YEL, NAVY)
    with_alpha(im, pl, ease(lt / 0.3))
    y = fade_text(im, (MX, 450), "Appelez ce numéro. C'est elle qui vous répond.", font("ExtraBold", 80), WHITE, MW, (lt - 0.2) / 0.35)
    s = pop((lt - 0.7) / 0.5)
    if s > 0:
        lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
        ld = ImageDraw.Draw(lay)
        bw, bh = 860 * min(1, s), 170 * min(1, s)
        cy = y + 180
        ld.rounded_rectangle((W / 2 - bw / 2, cy - bh / 2, W / 2 + bw / 2, cy + bh / 2), 40, fill=WHITE)
        if s > 0.6:
            ld.text((W / 2, cy), DEMO, font=font("ExtraBold", 96), fill=NAVY, anchor="mm")
        with_alpha(im, lay, min(1, s))
    return im


def reel_a():
    return [(2.8, a_hook), (3.4, a_answer), (3.6, a_dossier), (2.8, a_test), (3.2, cta_scene)]


# ---------- Reel B : mails du soir ----------
MAILS = [("Demande de devis — salle de bain", "DEVIS", GREEN), ("URGENT : fuite chez Mme Le Gall", "URGENT", RED),
         ("Facture fournisseur n°112", "FACTURE", ORANGE), ("Promo -30 % outillage", "PUB", (140, 148, 165)),
         ("Question sur le devis n°47", "DEVIS", GREEN)]


def mail_card(lay, x, y, subj, tag=None, col=None, ta=0):
    card(lay, (x, y, x + MW, y + 130), radius=26)
    ld = ImageDraw.Draw(lay)
    ld.rounded_rectangle((x + 30, y + 35, x + 90, y + 95), 12, fill=(235, 237, 242))
    ld.line((x + 30, y + 40, x + 60, y + 68, x + 90, y + 40), fill=GREY, width=4)
    ld.text((x + 115, y + 65), subj, font=font("SemiBold", 32), fill=INK, anchor="lm")
    if tag and ta > 0:
        f = font("Bold", 24)
        tw = ld.textlength(tag, font=f) + 36
        tl = Image.new("RGBA", lay.size, (0, 0, 0, 0))
        tdr = ImageDraw.Draw(tl)
        tdr.rounded_rectangle((x + MW - 30 - tw, y - 18, x + MW - 30, y + 26), 22, fill=col)
        tdr.text((x + MW - 30 - tw / 2, y + 4), tag, font=f, fill=WHITE, anchor="mm")
        with_alpha(lay, tl, ta)


def b_hook(lt, dur):
    im = BN()
    header(im)
    y = fade_text(im, (MX, 340), "21 h.", font("ExtraBold", 150), YEL, MW, lt / 0.25)
    y = fade_text(im, (MX, y), "La boîte mail déborde encore.", font("ExtraBold", 88), WHITE, MW, (lt - 0.35) / 0.3)
    yy = y + 70
    for i, (s, _, _) in enumerate(MAILS):
        t = ease((lt - 0.7 - i * 0.18) / 0.3)
        if t <= 0:
            continue
        lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
        mail_card(lay, MX, yy - 120 * (1 - t), s)
        with_alpha(im, lay, t)
        yy += 150
    return im


def b_sort(lt, dur):
    im = BL()
    header(im, dark=False)
    y = fade_text(im, (MX, 330), "Pendant que vous dormez, elle lit.", font("ExtraBold", 88), INK, MW, lt / 0.3, hl={"lit."}, hlfill=ORANGE)
    yy = y + 80
    for i, (s, tag, col) in enumerate(MAILS):
        lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
        mail_card(lay, MX, yy, s, tag, col, ease((lt - 0.6 - i * 0.35) / 0.25))
        im.alpha_composite(lay)
        yy += 160
    return im


def b_morning(lt, dur):
    im = BN()
    header(im)
    y = fade_text(im, (MX, 330), "7 h. Votre résumé est prêt.", font("ExtraBold", 88), WHITE, MW, lt / 0.3, hl={"7", "h."})
    t = ease((lt - 0.4) / 0.4)
    lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
    x0, y0 = MX, y + 60 + 80 * (1 - t)
    card(lay, (x0, y0, x0 + MW, y0 + 600), radius=36)
    ld = ImageDraw.Draw(lay)
    lay.alpha_composite(logo(70), (int(x0 + 36), int(y0 + 34)))
    ld.text((x0 + 125, y0 + 69), "Résumé du matin", font=font("Bold", 42), fill=INK, anchor="lm")
    ld.line((x0 + 36, y0 + 140, x0 + MW - 36, y0 + 140), fill=LINE, width=3)
    rows = [("2", "demandes de devis à traiter", GREEN), ("1", "urgence à rappeler", RED), ("1", "facture à regarder", ORANGE), ("12", "autres mails résumés", (140, 148, 165))]
    yy = y0 + 180
    for i, (n, l, c) in enumerate(rows):
        if ease((lt - 0.8 - i * 0.3) / 0.25) > 0:
            ld.rounded_rectangle((x0 + 36, yy, x0 + 126, yy + 76), 20, fill=c)
            ld.text((x0 + 81, yy + 38), n, font=font("ExtraBold", 40), fill=WHITE, anchor="mm")
            ld.text((x0 + 155, yy + 38), l, font=font("SemiBold", 36), fill=INK, anchor="lm")
        yy += 100
    with_alpha(im, lay, t)
    fade_text(im, (MX, y0 + 680), "À lire en deux minutes, avant le chantier.", font("SemiBold", 48), LIGHT, MW, (lt - 2.2) / 0.4)
    return im


def reel_b():
    return [(3.0, b_hook), (3.6, b_sort), (3.8, b_morning), (3.2, cta_scene)]


def stills(name, scenes):
    acc = 0
    for i, (dur, fn) in enumerate(scenes):
        fn(dur, dur).convert("RGB").save(f"{OUT}/chk_{name}_{i}.jpg", quality=80)
        if i == 0:
            fn(1.0, dur).convert("RGB").save(f"{OUT}/chk_{name}_0early.jpg", quality=80)



# ---------- Reel C : appelez-la à minuit (16/12) ----------
def c_hook(lt, dur):
    im = BN()
    header(im)
    y = fade_text(im, (MX, 420), "00:00", font("ExtraBold", 250), YEL, MW, 0.6 + lt / 0.3)
    y = fade_text(im, (MX, y + 30), "Appelez-la à minuit.", font("ExtraBold", 104), WHITE, MW, 0.5 + lt / 0.3)
    fade_text(im, (MX, y + 40), "Chiche ?", font("ExtraBold", 104), YEL, MW, (lt - 1.1) / 0.3)
    return im


def c_list(lt, dur):
    im = BL()
    header(im, dark=False)
    y = fade_text(im, (MX, 330), "Elle décroche. 24\u00a0h/24.", font("ExtraBold", 92), INK, MW, lt / 0.3)
    rows = ["Elle trie : clients, proches, fournisseurs", "Les démarcheurs : remerciés et bloqués",
            "Compte rendu par SMS après l'appel", "Créneau de rappel pris dans votre agenda Google"]
    yy = y + 70
    for i, r in enumerate(rows):
        t = ease((lt - 0.5 - i * 0.55) / 0.3)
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


def c_call(lt, dur):
    im = a_test(lt, dur)
    return im


def reel_c():
    return [(2.8, c_hook), (4.6, c_list), (3.8, c_call), (3.2, cta_scene)]


# ---------- Carrousel : c'est votre IA (21/12) ----------
def votre_ia():
    n = f"{PRE}_votre-ia"
    im = bg_navy(PW, PH)
    d = ImageDraw.Draw(im)
    brand_row(im, 80, 80, 64)
    pill(d, (80, 300), "C'EST VOTRE IA", font("Bold", 30), YEL, NAVY)
    y = text_block(d, (80, 410), "Elle commence comme une simple employée.", font("ExtraBold", 92), WHITE, 920, lh=1.08)
    text_block(d, (80, y + 40), "Et c'est vous qui la formez.", font("ExtraBold", 54), YEL, 920)
    pill(d, (80, PH - 200), "Glissez  →", font("Bold", 34), WHITE, NAVY)
    d.text((PW - 80, PH - 80), "1/3", font=font("Medium", 26), fill=LIGHT, anchor="rm")
    save(im, f"{n}_1")
    im = bg_light(PW, PH)
    d = ImageDraw.Draw(im)
    brand_row(im, 80, 80, 56, color=NAVY)
    y = text_block(d, (80, 210), "À votre façon, elle devient votre bras droit.", font("ExtraBold", 66), INK, 920, lh=1.1)
    steps = [("Vous lui expliquez", "Votre métier, et ce qui vous prend du temps."),
             ("Vous choisissez", "Les tâches à lui confier. Le reste, vous le gardez."),
             ("Elle travaille", "Appels, mails du matin, devis dictés à la voix, factures."),
             ("Le chantier, c'est vous", "Là, personne ne vous remplace.")]
    yy = y + 40
    for i, (t, s) in enumerate(steps):
        card(im, (80, yy, PW - 80, yy + 180), radius=28)
        d = ImageDraw.Draw(im)
        num_icon(d, 155, yy + 90, 40, i + 1)
        d.text((230, yy + 50), t, font=font("Bold", 38), fill=INK, anchor="lm")
        text_block(d, (230, yy + 85), s, font("Medium", 28), GREY, 740, lh=1.3)
        yy += 200
    footer(im, dark=False, page="2/3")
    save(im, f"{n}_2")
    cta_post(f"{n}_3", "3/3")


if __name__ == "__main__":
    compare()
    votre_ia()
    stills("b", reel_b())
    stills("c", reel_c())
    if MODE == "all":
        render(f"{OUT}/{PRE}_reel_mails-du-matin.mp4", reel_b())
        render(f"{OUT}/{PRE}_reel_appelez-la-minuit.mp4", reel_c())
