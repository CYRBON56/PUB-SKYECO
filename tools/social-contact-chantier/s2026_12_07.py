"""Contenu Contact Chantier programmé le 07/12/2026 pour combler le trou de la semaine du 14 au 20/12.
Sujet : les artisans n'installent rien (lien par SMS, pas de compte, pas de mot de passe) — reel.
Nouveauté testée cette semaine : accroche qui mise tout sur le point de vue de l'artisan (pas du patron),
jamais traité jusqu'ici dans les publications programmées.
"""
import sys, os
sys.path.insert(0, "/tmp/cc")
from lib import *
import posts
import reels
from reels import BN, BC, fade_text, with_alpha, header, cta_scene, render, LIGHT

PW, PH = 1080, 1350
PRE = "2026-12-07"

# ======================= REEL : un lien par SMS, rien à installer =======================


def sms_hook(lt, dur):
    im = BN()
    header(im)
    f = font("ExtraBold", 108)
    y = 460
    for i, (w, c) in enumerate([("Vos artisans n'ont", WHITE), ("rien à installer.", YEL)]):
        y = fade_text(im, (80, y), w, f, c, 940, (lt - i * 0.4) / 0.35) + 10
    fade_text(im, (80, y + 50), "Un lien reçu par SMS. C'est tout.", font("Bold", 50), LIGHT, 920, (lt - 1.6) / 0.4)
    return im


PHONE_STEPS = [
    ("09:14", "Chantier Dupont", "Nouvelle tâche : poser le carrelage SdB. Voir le plan →"),
]


def sms_phone(lt, dur):
    im = BC()
    header(im, dark=False)
    pill(ImageDraw.Draw(im), (80, 260), "CÔTÉ ARTISAN", font("Bold", 28), BLUE, WHITE)
    y = fade_text(im, (80, 350), "Il reçoit un SMS, il clique, il travaille.", font("ExtraBold", 58), INK, 920, lt / 0.35, hl={"il", "clique,"}, hlfill=BLUE)
    a = reels.ease((lt - 0.6) / 0.4)
    if a > 0:
        lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
        ld = ImageDraw.Draw(lay)
        bx0, by0, bx1, by1 = 140, y + 70, PW - 140, y + 70 + 340
        oy = 40 * (1 - a)
        card(lay, (bx0, by0 + oy, bx1, by1 + oy), radius=34)
        ld.text((bx0 + 36, by0 + oy + 34), "Contact Chantier", font=font("Bold", 30), fill=NAVY)
        ld.text((bx1 - 36, by0 + oy + 34), "09:14", font=font("Medium", 26), fill=GREY, anchor="ra")
        ld.rounded_rectangle((bx0 + 36, by0 + oy + 100, bx1 - 36, by1 + oy - 36), 24, fill=CREAM)
        text_block(ld, (bx0 + 60, by0 + oy + 130), "Nouvelle tâche :\nposer le carrelage SdB.\nVoir le plan →", font("Medium", 32), INK, bx1 - bx0 - 120, lh=1.3)
        with_alpha(im, lay, a)
    fade_text(im, (80, y + 480), "Pas de compte. Pas de mot de passe.", font("Bold", 44), RED, 920, (lt - 1.9) / 0.4)
    return im


SMS_ITEMS = [
    ("Rien à télécharger", "Le lien ouvre directement son espace."),
    ("Il ne voit que son lot", "Ses tâches, ses photos, rien d'autre."),
    ("Gratuit pour lui", "Aucun compte, aucun abonnement à gérer."),
]


def sms_items(lt, dur):
    im = BN()
    header(im)
    y = fade_text(im, (80, 380), "Pour l'artisan, c'est simple.", font("ExtraBold", 68), WHITE, 920, lt / 0.35)
    yy = y + 50
    for i, (t, s) in enumerate(SMS_ITEMS):
        a = reels.ease((lt - 0.5 - i * 0.35) / 0.35)
        lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
        ox = 60 * (1 - a)
        card(lay, (80 + ox, yy, PW - 80 + ox, yy + 180), radius=28)
        ld = ImageDraw.Draw(lay)
        check_icon(ld, 165 + ox, yy + 90, 36)
        ld.text((235 + ox, yy + 58), t, font=font("Bold", 38), fill=INK, anchor="lm")
        text_block(ld, (235 + ox, yy + 108), s, font("Medium", 28), GREY, 700, lh=1.3)
        with_alpha(im, lay, a)
        yy += 210
    return im


def reel_sms_artisan():
    render(f"{PRE}_reel_sms-artisan", [(3.0, sms_hook), (3.8, sms_phone), (3.6, sms_items), (3.4, cta_scene)])


if __name__ == "__main__":
    which = sys.argv[1]
    if which == "reel":
        reel_sms_artisan()
    elif which == "stills":
        for nm, fn, t in [("st_smshook", sms_hook, 2.8), ("st_smsphone", sms_phone, 3.6), ("st_smsitems", sms_items, 3.4)]:
            reels.still(nm, fn, t)
