"""Contenus Contact Chantier préparés le 30/11/2026 pour la semaine du 2026-12-07 au 2026-12-13.
Sujets : (1) le plan qui n'est jamais à jour (carrousel), (2) démo signalement + urgence (reel),
(3) offre 3 mois offerts (carrousel court), (4) le compte rendu qui s'écrit tout seul (reel).
Aucun de ces sujets ne reprend mythes / congés / groupe-chantier / coulisses-cyrille déjà programmés ou publiés.
"""
import sys, os
sys.path.insert(0, "/tmp/cc")
from lib import *
import posts
import reels
from reels import BN, BC, fade_text, with_alpha, header, cta_scene, render, phone, LIGHT

PW, PH = 1080, 1350
PRE = "2026-11-30"

# ======================= CARROUSEL : le plan qui n'est jamais à jour =======================

def pl_cover():
    im = bg_navy(PW, PH)
    d = ImageDraw.Draw(im)
    brand_row(im, 80, 80, 64)
    pill(d, (80, 300), "SUR LE TERRAIN", font("Bold", 28), YEL, NAVY)
    y = text_block(d, (80, 400), "Le plan que tout le monde regarde… sauf que ce n'est plus le bon.", font("ExtraBold", 72), WHITE, 920, lh=1.1, hl={"plus", "le", "bon."})
    y = text_block(d, (80, y + 36), "V2, V3, V4… imprimé le mois dernier, modifié hier. Qui a la bonne version sur le chantier ?", font("Medium", 38), (210, 222, 238), 880, lh=1.35)
    pill(d, (80, PH - 200), "Glissez  →", font("Bold", 34), WHITE, NAVY)
    d.text((PW - 80, PH - 70), "1/4", font=font("Medium", 26), fill=(180, 195, 215), anchor="rm")
    posts.save(im, f"{PRE}_plan_1")


def pl_probleme():
    im = bg_cream(PW, PH)
    d = ImageDraw.Draw(im)
    brand_row(im, 80, 80, 56, color=NAVY)
    pill(d, (80, 230), "LE PROBLÈME", font("Bold", 24), RED, WHITE)
    y = text_block(d, (80, 320), "Un plan papier périmé, ça coûte cher.", font("ExtraBold", 62), INK, 920, lh=1.12, hl={"périmé,"}, hlfill=RED)
    items = [
        ("Une réservation posée au mauvais endroit", "Parce que le plan affiché datait d'avant la modif."),
        ("Un appel pour redemander la bonne version", "Pendant que l'équipe attend sur place."),
        ("Une reprise qui aurait pu être évitée", "Juste pour un plan qui n'était plus à jour."),
    ]
    yy = y + 50
    for t, s in items:
        card(im, (80, yy, PW - 80, yy + 190), radius=28, fill=WHITE)
        d = ImageDraw.Draw(im)
        d.ellipse((120, yy + 55, 190, yy + 125), fill=RED)
        d.text((155, yy + 90), "!", font=font("ExtraBold", 48), fill=WHITE, anchor="mm")
        d.text((230, yy + 65), t, font=font("Bold", 32), fill=INK, anchor="lm")
        text_block(d, (230, yy + 110), s, font("Medium", 27), GREY, 700, lh=1.3)
        yy += 220
    posts.footer(im, dark=False, page="2/4")
    posts.save(im, f"{PRE}_plan_2")


def pl_solution():
    im = bg_navy(PW, PH)
    d = ImageDraw.Draw(im)
    pill(d, (80, 80), "AVEC CONTACT CHANTIER", font("Bold", 24), YEL, NAVY)
    y = text_block(d, (80, 170), "Un seul plan, toujours la bonne version.", font("ExtraBold", 62), WHITE, 920, lh=1.12, hl={"toujours", "la", "bonne"})
    items = [
        ("Le plan à jour, pour tout le monde", "Mis à jour une fois, visible par tous les lots."),
        ("Chaque signalement posé dessus", "Photo, urgence et lot, au bon endroit."),
        ("Plus de doute sur la version", "Tout le monde regarde la même chose."),
    ]
    yy = y + 50
    for t, s in items:
        card(im, (80, yy, PW - 80, yy + 190), radius=28)
        d = ImageDraw.Draw(im)
        check_icon(d, 160, yy + 95, 38)
        d.text((230, yy + 65), t, font=font("Bold", 34), fill=INK, anchor="lm")
        text_block(d, (230, yy + 112), s, font("Medium", 28), GREY, 700, lh=1.3)
        yy += 220
    posts.footer(im, dark=True, page="3/4")
    posts.save(im, f"{PRE}_plan_3")


def plan_pas_a_jour():
    pl_cover()
    pl_probleme()
    pl_solution()
    posts.cta(f"{PRE}_plan_4", page="4/4")


# ======================= REEL : démo signalement + urgence =======================

def dem_hook(lt, dur):
    im = BN()
    header(im)
    y = fade_text(im, (80, 480), "Un problème sur le chantier ?", font("ExtraBold", 92), WHITE, 920, lt / 0.35)
    fade_text(im, (80, y + 30), "Une photo. Un lot. Une urgence.", font("Bold", 54), YEL, 920, (lt - 1.0) / 0.4, hl={"urgence."})
    return im


def dem_photo(lt, dur):
    im = BC()
    header(im, dark=False)
    y = fade_text(im, (80, 380), "Il prend la photo, directement depuis son lien.", font("ExtraBold", 58), INK, 920, lt / 0.35, hl={"lien."}, hlfill=BLUE)
    pt = ease((lt - 0.3) / 0.4)
    lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
    px, py = 290, y + 60 + 160 * (1 - pt)
    sx0, sy0, sx1, sy1 = phone(lay, px, py, 500, 760)
    ld = ImageDraw.Draw(lay)
    # viewfinder
    ld.rounded_rectangle((sx0 + 30, sy0 + 40, sx1 - 30, sy0 + 420), 24, fill=(40, 46, 58))
    ld.rounded_rectangle((sx0 + 70, sy0 + 120, sx1 - 70, sy0 + 340), 16, outline=(120, 130, 145), width=3)
    ld.ellipse(((sx0 + sx1) / 2 - 46, sy0 + 460, (sx0 + sx1) / 2 + 46, sy0 + 552), fill=WHITE, outline=LGREY, width=5)
    with_alpha(im, lay, pt)
    ut = ease((lt - 1.1) / 0.35)
    if ut > 0:
        lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
        ld = ImageDraw.Draw(lay)
        chips = [("Normal", GREEN), ("À surveiller", ORANGE), ("Urgent", RED)]
        cx = sx0 + 40
        cy = sy0 + 610
        for i, (t, col) in enumerate(chips):
            sel = i == 2
            fb = font("Bold", 26)
            tw = ld.textlength(t, font=fb) + 50
            fill = col if sel else WHITE
            txt = WHITE if sel else col
            ld.rounded_rectangle((cx, cy, cx + tw, cy + 56), 28, fill=fill, outline=col, width=3)
            ld.text((cx + tw / 2, cy + 28), t, font=fb, fill=txt, anchor="mm")
            cx += tw + 16
        with_alpha(im, lay, ut)
    fade_text(im, (80, 1560), "Lot, urgence, photo : posés en 10 secondes.", font("Bold", 44), ORANGE, 920, (lt - 1.8) / 0.4, align="center")
    return im


def dem_plan(lt, dur):
    im = BN()
    header(im)
    y = fade_text(im, (80, 380), "Et ça apparaît sur le plan, en rouge.", font("ExtraBold", 72), WHITE, 920, lt / 0.35, hl={"rouge."}, hlfill=RED)
    box = (60, y + 60, PW - 60, y + 60 + 600)
    prog = [(lt - 0.6 - i * 0.4) / 0.3 for i in range(4)]
    posts.plan_scene(im, box, prog=prog, r=38)
    fade_text(im, (80, box[3] + 60), "Tout le monde le voit, au bon endroit.", font("Bold", 46), YEL, 920, (lt - 2.3) / 0.35)
    return im


def reel_demo_signalement():
    render(f"{PRE}_reel_demo-signalement", [(2.8, dem_hook), (4.0, dem_photo), (3.6, dem_plan), (3.4, cta_scene)])


# ======================= POST : offre 3 mois offerts =======================

def of_cover():
    im = bg_navy(PW, PH)
    d = ImageDraw.Draw(im)
    brand_row(im, 80, 80, 64)
    pill(d, (80, 300), "VOUS HÉSITEZ ENCORE ?", font("Bold", 26), YEL, NAVY)
    y = text_block(d, (80, 400), "Testez Contact Chantier sur un vrai chantier, 3 mois, sans rien payer.", font("ExtraBold", 66), WHITE, 920, lh=1.12, hl={"3", "mois,", "sans", "rien", "payer."})
    items = ["Chantiers, artisans et CCTP illimités", "Pas de carte bancaire, pas d'engagement", "Démo de 15 minutes si vous préférez d'abord regarder"]
    yy = y + 50
    for it in items:
        d.ellipse((80, yy + 6, 108, yy + 34), fill=YEL)
        d.text((95, yy + 20), "✓", font=font("ExtraBold", 24), fill=NAVY, anchor="mm")
        d.text((132, yy + 20), it, font=font("SemiBold", 32), fill=(225, 232, 242), anchor="lm")
        yy += 64
    pill(d, (80, PH - 200), "Glissez  →", font("Bold", 34), WHITE, NAVY)
    d.text((PW - 80, PH - 70), "1/2", font=font("Medium", 26), fill=(180, 195, 215), anchor="rm")
    posts.save(im, f"{PRE}_offre_1")


def offre_3mois():
    of_cover()
    posts.cta(f"{PRE}_offre_2", page="2/2")


# ======================= REEL : le compte rendu qui s'écrit tout seul =======================

def cr_hook(lt, dur):
    im = BC()
    header(im, dark=False)
    y = fade_text(im, (80, 480), "Vendredi soir.", font("ExtraBold", 100), INK, 920, lt / 0.35)
    fade_text(im, (80, y + 20), "Encore le compte rendu à rédiger ?", font("Bold", 56), RED, 920, (lt - 0.8) / 0.4, hl={"compte", "rendu"}, hlfill=RED)
    return im


def cr_doc(lt, dur):
    im = BN()
    header(im)
    y = fade_text(im, (80, 380), "Il se prépare tout seul, au fil du chantier.", font("ExtraBold", 66), WHITE, 920, lt / 0.35, hl={"tout", "seul,"})
    top = y + 60
    lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
    card(lay, (100, top, PW - 100, top + 820), radius=30)
    ld = ImageDraw.Draw(lay)
    ld.text((140, top + 50), "Compte rendu · Chantier Le Goff", font=font("Bold", 32), fill=INK, anchor="lm")
    rows = ["Plomberie — attentes posées, photo jointe", "Électricité — réservation VMC validée", "Maçonnerie — signalement traité", "Menuiserie — porte SdB posée"]
    yy = top + 130
    for i, r_ in enumerate(rows):
        a = ease((lt - 0.6 - i * 0.35) / 0.3)
        if a <= 0:
            continue
        if a > 0.6:
            check_icon(ld, 170, yy + 20, 24)
        ld.text((210, yy + 20), r_, font=font("SemiBold", 28), fill=INK if a > 0.6 else LGREY, anchor="lm")
        yy += 90
    with_alpha(im, lay, ease((lt - 0.3) / 0.4))
    fade_text(im, (80, 1560), "Vous le relisez, vous l'envoyez. C'est tout.", font("Bold", 44), YEL, 920, (lt - 2.4) / 0.4, align="center")
    return im


def reel_compte_rendu():
    render(f"{PRE}_reel_compte-rendu", [(3.0, cr_hook), (6.0, cr_doc), (3.4, cta_scene)])


if __name__ == "__main__":
    w = sys.argv[1]
    if w == "posts":
        plan_pas_a_jour()
        offre_3mois()
    elif w == "reel1":
        reel_demo_signalement()
    elif w == "reel2":
        reel_compte_rendu()
    elif w == "stills":
        for nm, fn, t in [("st_demhook", dem_hook, 1.2), ("st_demphoto", dem_photo, 1.9),
                           ("st_demplan", dem_plan, 2.9), ("st_crhook", cr_hook, 1.1), ("st_crdoc", cr_doc, 2.2)]:
            reels.still(nm, fn, t)
