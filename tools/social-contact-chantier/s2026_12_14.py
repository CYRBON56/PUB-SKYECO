"""Contenu Contact Chantier programmé le 14/12/2026 pour combler les trous des semaines du 14 au 27/12.
Sujets : (1) mythe "c'est long à installer" (post), (2) devis signé -> tâches en 2 min (reel),
(3) mythe "mon client va m'appeler encore plus" (post), (4) reprise de janvier (post),
(5) carnet d'artisans réutilisable + logo cabinet (reel), (6) offre 3 mois offerts (post),
(7) le compte rendu qui se prépare tout seul (reel).
Nouveauté testée cette semaine : format "mythe / réalité" (démontage d'idée reçue avec un fait concret),
jamais utilisé jusqu'ici dans les publications programmées — inspiré des publications LinkedIn qui ont le
mieux marché ce mois-ci (idées reçues sur l'assainissement, format court et concret).
"""
import sys, os
sys.path.insert(0, "/tmp/cc")
from lib import *
import posts
import reels
from reels import BN, BC, fade_text, with_alpha, header, cta_scene, render, LIGHT

PW, PH = 1080, 1350
PRE = "2026-12-14"

# ======================= POST : mythe "c'est long à installer" =======================

def myth_install():
    im = bg_navy(PW, PH)
    d = ImageDraw.Draw(im)
    brand_row(im, 80, 80, 64)
    pill(d, (80, 300), "IDÉE REÇUE", font("Bold", 26), YEL, NAVY)
    y = text_block(d, (80, 390), "« Un outil de suivi de chantier, c'est long à mettre en place. »", font("ExtraBold", 62), WHITE, 920, lh=1.16, hl={"long"}, hlfill=YEL)
    yy = y + 60
    card(im, (80, yy, PW - 80, yy + 400), radius=30, fill=CREAM)
    d = ImageDraw.Draw(im)
    pill(d, (120, yy + 36), "EN VRAI", font("Bold", 24), GREEN, WHITE)
    d.text((120, yy + 110), "10 minutes.", font=font("ExtraBold", 64), fill=NAVY)
    text_block(d, (120, yy + 195), "Vous importez le devis signé, les lots se créent tout seuls.\nVos artisans reçoivent leur lien par SMS dans la foulée.", font("Medium", 32), GREY, 820, lh=1.4)
    posts.footer(im, dark=True)
    posts.save(im, f"{PRE}_myth-install")


# ======================= POST : mythe "mon client va m'appeler encore plus" =======================

def myth_client():
    im = bg_cream(PW, PH)
    d = ImageDraw.Draw(im)
    brand_row(im, 80, 80, 64, color=NAVY)
    pill(d, (80, 270), "IDÉE REÇUE", font("Bold", 26), RED, WHITE)
    y = text_block(d, (80, 360), "« Si mon client a accès au suivi, il va m'appeler encore plus. »", font("ExtraBold", 60), INK, 920, lh=1.16, hl={"encore", "plus."}, hlfill=RED)
    yy = y + 60
    card(im, (80, yy, PW - 80, yy + 330), radius=30)
    d = ImageDraw.Draw(im)
    pill(d, (120, yy + 36), "EN VRAI", font("Bold", 24), GREEN, WHITE)
    text_block(d, (120, yy + 110), "C'est l'inverse.", font("ExtraBold", 54), BLUE, 840)
    text_block(d, (120, yy + 180), "Il suit l'avancement et les photos tout seul, en lecture seule, et reçoit un mail à chaque étape validée. Il n'a plus besoin de vous appeler pour savoir où ça en est.", font("Medium", 32), GREY, 840, lh=1.35)
    text_block(d, (80, yy + 380), "Et il ne voit jamais vos prix.", font("Bold", 38), ORANGE, 900)
    posts.footer(im, dark=False)
    posts.save(im, f"{PRE}_myth-client")


# ======================= POST : reprise de janvier =======================

def reprise_janvier():
    im = bg_navy(PW, PH)
    d = ImageDraw.Draw(im)
    brand_row(im, 80, 80, 64)
    pill(d, (80, 260), "AVANT LA REPRISE", font("Bold", 26), YEL, NAVY)
    y = text_block(d, (80, 345), "Janvier, ça repart vite. Vos chantiers, eux, doivent être prêts.", font("ExtraBold", 54), WHITE, 920, lh=1.14, hl={"prêts."})
    items = [
        ("Les devis signés fin d'année", "deviennent les tâches de janvier en 10 minutes."),
        ("Vos équipes reprennent", "chacune sait déjà ce qu'il reste à faire."),
        ("Vos clients sont rassurés", "ils voient que le chantier redémarre."),
    ]
    yy = y + 40
    for t, s in items:
        card(im, (80, yy, PW - 80, yy + 155), radius=26)
        d = ImageDraw.Draw(im)
        check_icon(d, 155, yy + 77, 32)
        d.text((220, yy + 52), t, font=font("Bold", 30), fill=INK, anchor="lm")
        text_block(d, (220, yy + 95), s, font("Medium", 25), GREY, 720, lh=1.3)
        yy += 180
    d = ImageDraw.Draw(im)
    text_block(d, (80, yy + 30), "3 mois offerts pour démarrer l'année\n→ contactchantier.com", font("Bold", 34), YEL, 900, lh=1.35)
    posts.save(im, f"{PRE}_reprise-janvier")


# ======================= POST : offre 3 mois offerts =======================

def offre_rappel():
    im = bg_cream(PW, PH)
    d = ImageDraw.Draw(im)
    brand_row(im, 80, 80, 64, color=NAVY)
    y = text_block(d, (80, 260), "On remet les pendules à l'heure pour 2027.", font("ExtraBold", 72), INK, 920, lh=1.1, hl={"2027."}, hlfill=BLUE)
    text_block(d, (80, y + 30), "3 mois offerts sur un vrai chantier, sans carte bancaire, sans engagement.", font("Medium", 36), GREY, 900, lh=1.35)
    yy = y + 180
    card(im, (80, yy, PW - 80, yy + 400), radius=30)
    d = ImageDraw.Draw(im)
    items = ["Chantiers, artisans et CCTP illimités", "Vos artisans : toujours gratuit", "Données hébergées en UE, chiffrées"]
    iy = yy + 55
    for it in items:
        check_icon(d, 150, iy + 22, 28)
        d.text((205, iy + 22), it, font=font("SemiBold", 34), fill=INK, anchor="lm")
        iy += 100
    bw, bh = 700, 110
    by = PH - 220
    d.rounded_rectangle(((PW - bw) / 2, by, (PW + bw) / 2, by + bh), bh / 2, fill=NAVY)
    d.text((PW / 2, by + bh / 2), "contactchantier.com", font=font("ExtraBold", 46), fill=YEL, anchor="mm")
    d.text((PW / 2, by + bh + 55), "Démo possible en 15 minutes.", font=font("Medium", 30), fill=GREY, anchor="mm")
    posts.save(im, f"{PRE}_offre-rappel")


# ======================= REEL : devis signé -> tâches en 2 minutes =======================

def dv_hook(lt, dur):
    im = BN()
    header(im)
    f = font("ExtraBold", 104)
    y = 480
    for i, (w, c) in enumerate([("Devis signé.", WHITE), ("Tâches prêtes.", YEL)]):
        y = fade_text(im, (80, y), w, f, c, 940, (lt - i * 0.4) / 0.35) + 10
    fade_text(im, (80, y + 60), "Chrono : 2 minutes.", font("Bold", 56), LIGHT, 920, (lt - 1.5) / 0.4)
    return im


def dv_import(lt, dur):
    im = BC()
    header(im, dark=False)
    y = fade_text(im, (80, 350), "Vous importez le devis signé.", font("ExtraBold", 66), INK, 920, lt / 0.35, hl={"devis", "signé."}, hlfill=BLUE)
    a = reels.ease((lt - 0.4) / 0.4)
    if a > 0:
        lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
        dx, dy = 240, y + 60 + 50 * (1 - a)
        card(lay, (dx, dy, dx + 600, dy + 420), radius=26)
        ld = ImageDraw.Draw(lay)
        ld.rounded_rectangle((dx + 40, dy + 40, dx + 160, dy + 96), 14, fill=RED)
        ld.text((dx + 100, dy + 68), "PDF", font=font("ExtraBold", 32), fill=WHITE, anchor="mm")
        ld.text((dx + 190, dy + 68), "Devis N°2026-118", font=font("Bold", 34), fill=INK, anchor="lm")
        rows = ["Terrassement", "Pose bordures", "Enrobé 120 m²", "Portail alu"]
        ry = dy + 160
        for r_ in rows:
            ld.rounded_rectangle((dx + 40, ry, dx + 560, ry + 16), 8, fill=LGREY)
            ry += 64
        with_alpha(im, lay, a)
    fade_text(im, (80, y + 540), "Les prix ne partent jamais aux équipes.", font("Bold", 42), ORANGE, 920, (lt - 1.6) / 0.35)
    return im


def dv_tasks(lt, dur):
    im = BN()
    header(im)
    y = fade_text(im, (80, 380), "Chaque ligne devient une tâche.", font("ExtraBold", 72), WHITE, 920, lt / 0.35, hl={"une", "tâche."})
    rows = ["Terrassement", "Pose bordures", "Enrobé 120 m²", "Portail alu"]
    yy = y + 50
    lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
    card(lay, (80, yy, PW - 80, yy + 460), radius=30)
    ld = ImageDraw.Draw(lay)
    ld.text((130, yy + 50), "TÂCHES · ÉQUIPE A", font=font("Bold", 28), fill=BLUE)
    ry = yy + 110
    for i, r_ in enumerate(rows):
        s = reels.pop((lt - 0.5 - i * 0.25) / 0.3)
        if s > 0:
            ld.ellipse((130, ry - 2, 174, ry + 42), outline=LGREY, width=4)
            ld.text((195, ry + 20), r_, font=font("SemiBold", 34), fill=INK, anchor="lm")
        ry += 90
    with_alpha(im, lay, reels.ease((lt - 0.3) / 0.3))
    fade_text(im, (80, yy + 500), "Confiées à l'équipe qui va sur le chantier.", font("Bold", 40), YEL, 920, (lt - 1.9) / 0.35)
    return im


def reel_devis_2min():
    render(f"{PRE}_reel_devis-2min", [(3.0, dv_hook), (4.0, dv_import), (3.8, dv_tasks), (3.4, cta_scene)])


# ======================= REEL : carnet d'artisans + logo cabinet =======================

def ca_hook(lt, dur):
    im = BC()
    header(im, dark=False)
    y = fade_text(im, (80, 480), "Vos artisans habituels ?", font("ExtraBold", 92), INK, 920, lt / 0.35)
    fade_text(im, (80, y + 20), "Vous ne les ressaisissez jamais deux fois.", font("Bold", 52), BLUE, 920, (lt - 0.9) / 0.4, hl={"jamais"}, hlfill=BLUE)
    return im


def ca_carnet(lt, dur):
    im = BN()
    header(im)
    y = fade_text(im, (80, 380), "Un carnet d'artisans, réutilisable.", font("ExtraBold", 70), WHITE, 920, lt / 0.35, hl={"réutilisable."})
    names = [("Dupont Plomberie", "Plomberie"), ("Le Goff Élec", "Électricité"), ("Morvan Maçonnerie", "Maçonnerie")]
    yy = y + 50
    for i, (n, lot) in enumerate(names):
        a = reels.ease((lt - 0.5 - i * 0.3) / 0.3)
        lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
        ox = 60 * (1 - a)
        card(lay, (80 + ox, yy, PW - 80 + ox, yy + 160), radius=26)
        ld = ImageDraw.Draw(lay)
        ld.ellipse((120 + ox, yy + 40, 200 + ox, yy + 120), fill=BLUE)
        ld.text((160 + ox, yy + 80), n[0], font=font("ExtraBold", 40), fill=WHITE, anchor="mm")
        ld.text((230 + ox, yy + 60), n, font=font("Bold", 34), fill=INK, anchor="lm")
        ld.text((230 + ox, yy + 105), lot, font=font("Medium", 28), fill=GREY, anchor="lm")
        with_alpha(im, lay, a)
        yy += 185
    fade_text(im, (80, yy + 30), "Un clic, et ils sont sur le nouveau chantier.", font("Bold", 38), YEL, 920, (lt - 1.6) / 0.35)
    return im


def ca_logo(lt, dur):
    im = BC()
    header(im, dark=False)
    y = fade_text(im, (80, 400), "Votre cabinet, votre image.", font("ExtraBold", 78), INK, 920, lt / 0.35, hl={"votre", "image."}, hlfill=BLUE)
    a = reels.ease((lt - 0.5) / 0.4)
    if a > 0:
        lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
        dy = y + 60
        card(lay, (140, dy, PW - 140, dy + 420), radius=30)
        ld = ImageDraw.Draw(lay)
        ld.rounded_rectangle((140, dy, PW - 140, dy + 140), 30, fill=NAVY)
        ld.rounded_rectangle((140, dy + 110, PW - 140, dy + 140), 0, fill=NAVY)
        ld.ellipse((180, dy + 40, 260, dy + 120), fill=YEL)
        ld.text((220, dy + 80), "A", font=font("ExtraBold", 44), fill=NAVY, anchor="mm")
        ld.text((290, dy + 80), "Cabinet Archi&Co", font=font("Bold", 36), fill=WHITE, anchor="lm")
        ld.text((180, dy + 190), "Logo, couleur et image de couverture", font=font("SemiBold", 32), fill=INK, anchor="lm")
        ld.text((180, dy + 235), "visibles par tous vos artisans, sur chaque chantier.", font=font("Medium", 28), fill=GREY, anchor="lm")
        with_alpha(im, lay, a)
    fade_text(im, (80, y + 540), "Vos artisans savent pour qui ils travaillent.", font("Bold", 38), BLUE, 920, (lt - 1.9) / 0.35)
    return im


def reel_carnet_artisans():
    render(f"{PRE}_reel_carnet-artisans", [(3.0, ca_hook), (3.6, ca_carnet), (3.8, ca_logo), (3.4, cta_scene)])


# ======================= REEL : le compte rendu qui se prépare tout seul =======================

def cr_hook(lt, dur):
    im = BN()
    header(im)
    y = fade_text(im, (80, 480), "Le compte rendu de réunion ?", font("ExtraBold", 84), WHITE, 920, lt / 0.35)
    fade_text(im, (80, y + 20), "Il est déjà prêt avant la réunion.", font("Bold", 54), YEL, 920, (lt - 0.9) / 0.4, hl={"déjà", "prêt"}, hlfill=YEL)
    return im


def cr_before(lt, dur):
    im = BC()
    header(im, dark=False)
    y = fade_text(im, (80, 350), "Avant, un vendredi soir classique :", font("ExtraBold", 58), INK, 920, lt / 0.35)
    items = ["Relire tous les messages de la semaine", "Retrouver qui a dit quoi, sur quel lot", "Rédiger le compte rendu, seul, le soir"]
    yy = y + 50
    for i, it in enumerate(items):
        a = reels.ease((lt - 0.4 - i * 0.3) / 0.3)
        lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
        ld = ImageDraw.Draw(lay)
        ld.ellipse((100, yy + 10, 150, yy + 60), fill=RED)
        ld.text((125, yy + 35), "!", font=font("ExtraBold", 32), fill=WHITE, anchor="mm")
        ld.text((175, yy + 35), it, font=font("SemiBold", 32), fill=INK, anchor="lm")
        with_alpha(im, lay, a)
        yy += 95
    fade_text(im, (80, yy + 40), "Une à deux heures perdues, chaque semaine.", font("Bold", 38), RED, 920, (lt - 1.6) / 0.35)
    return im


def cr_after(lt, dur):
    im = BN()
    header(im)
    y = fade_text(im, (80, 380), "Avec Contact Chantier :", font("ExtraBold", 66), WHITE, 920, lt / 0.35)
    items = [("Chaque coche, chaque photo", "est déjà horodatée et classée par lot."), ("Le compte rendu se construit", "tout seul, au fil de la semaine."), ("Il ne reste qu'à l'envoyer", "en un clic, à qui vous voulez.")]
    yy = y + 50
    for i, (t, s) in enumerate(items):
        a = reels.ease((lt - 0.4 - i * 0.35) / 0.35)
        lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
        ox = 60 * (1 - a)
        card(lay, (80 + ox, yy, PW - 80 + ox, yy + 180), radius=28)
        ld = ImageDraw.Draw(lay)
        check_icon(ld, 165 + ox, yy + 90, 36)
        ld.text((235 + ox, yy + 58), t, font=font("Bold", 36), fill=INK, anchor="lm")
        text_block(ld, (235 + ox, yy + 108), s, font("Medium", 26), GREY, 700, lh=1.3)
        with_alpha(im, lay, a)
        yy += 205
    return im


def reel_compte_rendu():
    render(f"{PRE}_reel_compte-rendu", [(3.0, cr_hook), (3.8, cr_before), (4.2, cr_after), (3.4, cta_scene)])


if __name__ == "__main__":
    which = sys.argv[1]
    if which == "posts":
        myth_install(); myth_client(); reprise_janvier(); offre_rappel()
    elif which == "reel1":
        reel_devis_2min()
    elif which == "reel2":
        reel_carnet_artisans()
    elif which == "reel3":
        reel_compte_rendu()
    elif which == "stills":
        for nm, fn, t in [("st_dvhook", dv_hook, 2.8), ("st_dvimport", dv_import, 3.6), ("st_dvtasks", dv_tasks, 3.4),
                           ("st_cahook", ca_hook, 2.8), ("st_cacarnet", ca_carnet, 3.3), ("st_calogo", ca_logo, 3.4),
                           ("st_crhook", cr_hook, 2.8), ("st_crbefore", cr_before, 3.4), ("st_crafter", cr_after, 3.6)]:
            reels.still(nm, fn, t)
