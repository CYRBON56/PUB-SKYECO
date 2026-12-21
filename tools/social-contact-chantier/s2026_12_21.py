"""Contenu Contact Chantier programmé le 21/12/2026 pour combler les trous jusqu'au 02/01/2027.
Sujets : (1) problème quotidien "le plan n'est jamais à jour" (post), (2) démo 15s "un lien SMS, rien
à installer" (reel), (3) mythe "suivre un chantier à plusieurs artisans = multiplier les groupes
WhatsApp" avec clin d'oeil nouvelle année (post), (4) avant/après chaos WhatsApp vs Contact Chantier (reel).
Nouveauté testée cette semaine : horaire. Le post du 29/12 est programmé à 11h00 (au lieu de 12h30 par
défaut) pour coller au pic identifié par getBestTimeToPostByNetwork sur Facebook et LinkedIn (meilleur
score vers 10h-12h, pic LinkedIn à 11h) ; jamais testé jusqu'ici sur les publications programmées.
"""
import sys, os
sys.path.insert(0, "/tmp/cc")
from lib import *
import posts
import reels
from reels import BN, BC, fade_text, with_alpha, header, cta_scene, render, LIGHT, phone

PW, PH = 1080, 1350
PRE = "2026-12-21"

# ======================= POST : "le plan n'est jamais à jour" =======================

def plan_a_jour():
    im = bg_navy(PW, PH)
    d = ImageDraw.Draw(im)
    brand_row(im, 80, 80, 64)
    pill(d, (80, 300), "PROBLÈME DU QUOTIDIEN", font("Bold", 26), YEL, NAVY)
    y = text_block(d, (80, 390), "« Le plan que j'ai sur le chantier, c'est celui d'il y a 3 semaines. »", font("ExtraBold", 56), WHITE, 920, lh=1.16, hl={"3", "semaines."}, hlfill=YEL)
    yy = y + 60
    card(im, (80, yy, PW - 80, yy + 400), radius=30, fill=CREAM)
    d = ImageDraw.Draw(im)
    pill(d, (120, yy + 36), "AVEC CONTACT CHANTIER", font("Bold", 24), GREEN, WHITE)
    d.text((120, yy + 110), "Un seul plan, à jour.", font=font("ExtraBold", 54), fill=NAVY)
    text_block(d, (120, yy + 185), "Chaque architecte ou artisan voit la dernière version, par lot.\nLes signalements et validations se font directement dessus.", font("Medium", 31), GREY, 820, lh=1.4)
    posts.footer(im, dark=True)
    posts.save(im, f"{PRE}_plan-a-jour")


# ======================= REEL : un lien SMS, rien à installer =======================

def sms_hook(lt, dur):
    im = BC()
    header(im, dark=False)
    y = fade_text(im, (80, 480), "Un nouvel artisan sur le chantier ?", font("ExtraBold", 80), INK, 920, lt / 0.35)
    fade_text(im, (80, y + 20), "Il reçoit un SMS. C'est tout.", font("Bold", 52), BLUE, 920, (lt - 0.9) / 0.4, hl={"SMS."}, hlfill=BLUE)
    return im


def sms_recoit(lt, dur):
    im = BN()
    header(im)
    y = fade_text(im, (80, 360), "Pas de compte à créer.", font("ExtraBold", 70), WHITE, 920, lt / 0.35, hl={"Pas", "de", "compte"})
    pt = reels.ease((lt - 0.35) / 0.45)
    lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
    px, py = 250, y + 50 + 160 * (1 - pt)
    sx0, sy0, sx1, sy1 = phone(lay, px, py, 580, 720)
    ld = ImageDraw.Draw(lay)
    ld.text(((sx0 + sx1) / 2, sy0 + 90), "Messages", font=font("Bold", 28), fill=INK, anchor="mm")
    ld.line((sx0, sy0 + 128, sx1, sy0 + 128), fill=LGREY, width=2)
    with_alpha(im, lay, pt)
    bt = reels.ease((lt - 1.0) / 0.4)
    if bt > 0:
        lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
        ld = ImageDraw.Draw(lay)
        bx0, by0 = sx0 + 28, sy0 + 170 + 30 * (1 - bt)
        msg = "Bonjour Yann, votre accès chantier Le Bris :"
        fm = font("Medium", 28)
        lines = wrap(ld, msg, fm, 400)
        bh = 44 + len(lines) * 38 + 58
        ld.rounded_rectangle((bx0, by0, bx0 + 460, by0 + bh), 28, fill=(229, 229, 234))
        yy = by0 + 26
        for ln in lines:
            ld.text((bx0 + 26, yy), ln, font=fm, fill=INK)
            yy += 38
        ld.text((bx0 + 26, yy + 6), "contactchantier.com/c/…", font=font("SemiBold", 28), fill=(10, 110, 230))
        with_alpha(im, lay, bt)
    fade_text(im, (80, 1510), "Il clique, il est sur le chantier.", font("Bold", 42), YEL, 920, (lt - 1.7) / 0.35, align="center")
    return im


def sms_coche(lt, dur):
    im = BC()
    header(im, dark=False)
    y = fade_text(im, (80, 360), "Il coche sa tâche, photo à l'appui.", font("ExtraBold", 60), INK, 920, lt / 0.35, hl={"coche"}, hlfill=BLUE)
    yy = y + 60
    lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
    card(lay, (80, yy, PW - 80, yy + 480), radius=30)
    ld = ImageDraw.Draw(lay)
    ld.text((130, yy + 50), "LOT PLOMBERIE", font=font("Bold", 28), fill=BLUE)
    s = reels.pop((lt - 0.6) / 0.35)
    if s > 0:
        check_icon(ld, 150, yy + 140, 30 * max(0.01, s))
    else:
        ld.ellipse((120, yy + 110, 180, yy + 170), outline=LGREY, width=5)
    ld.text((210, yy + 140), "Attentes eau posées", font=font("SemiBold", 34), fill=INK if s > 0 else GREY, anchor="lm")
    a2 = reels.ease((lt - 1.0) / 0.4)
    if a2 > 0:
        ld.rounded_rectangle((130, yy + 210, 430, yy + 410), 20, fill=LGREY)
        ld.rectangle((160, yy + 240, 400, yy + 380), fill=(170, 180, 195))
        ld.text((280, yy + 310), "📷", font=font("Bold", 50), fill=WHITE, anchor="mm")
    with_alpha(im, lay, reels.ease((lt - 0.3) / 0.3))
    fade_text(im, (80, yy + 540), "Gratuit pour vos artisans. Toujours.", font("Bold", 40), ORANGE, 920, (lt - 1.9) / 0.35)
    return im


def reel_lien_sms():
    render(f"{PRE}_reel_lien-sms", [(2.8, sms_hook), (4.0, sms_recoit), (3.8, sms_coche), (3.4, cta_scene)])


# ======================= POST : mythe "multiplier les groupes WhatsApp" =======================

def myth_whatsapp():
    im = bg_cream(PW, PH)
    d = ImageDraw.Draw(im)
    brand_row(im, 80, 80, 64, color=NAVY)
    pill(d, (80, 270), "IDÉE REÇUE", font("Bold", 26), RED, WHITE)
    y = text_block(d, (80, 360), "« Suivre un chantier à plusieurs artisans, ça veut dire encore plus de groupes WhatsApp. »", font("ExtraBold", 50), INK, 920, lh=1.18, hl={"plus", "de", "groupes", "WhatsApp."}, hlfill=RED)
    yy = y + 50
    card(im, (80, yy, PW - 80, yy + 350), radius=30)
    d = ImageDraw.Draw(im)
    pill(d, (120, yy + 36), "EN VRAI", font("Bold", 24), GREEN, WHITE)
    text_block(d, (120, yy + 110), "Un seul espace par chantier.", font("ExtraBold", 50), BLUE, 840)
    text_block(d, (120, yy + 175), "Chaque artisan n'y voit que son lot : ses tâches, ses plans, ses messages. Fini les messages qui ne sont pas pour vous.", font("Medium", 31), GREY, 840, lh=1.35)
    d.text((80, yy + 390), "2027 commence sans notifications perdues.", font=font("Bold", 34), fill=ORANGE)
    posts.footer(im, dark=False)
    posts.save(im, f"{PRE}_myth-whatsapp")


# ======================= REEL : avant/après WhatsApp vs Contact Chantier =======================

def av_hook(lt, dur):
    im = BN()
    header(im)
    f = font("ExtraBold", 92)
    y = 460
    for i, (w, c) in enumerate([("Un chantier.", WHITE), ("3 groupes WhatsApp.", YEL), ("0 réponse claire.", WHITE)]):
        y = fade_text(im, (80, y), w, f, c, 940, (lt - i * 0.42) / 0.35) + 8
    return im


def av_avant(lt, dur):
    im = BC()
    header(im, dark=False)
    pill(ImageDraw.Draw(im), (80, 270), "AVANT", font("Bold", 26), RED, WHITE)
    fb = font("SemiBold", 30)
    msgs = [("Tu as vu pour la VMC ?", 260, False), ("C'est pour quel lot ??", 460, True), ("Je retrouve plus la photo", 160, False), ("Qui a la dernière version du plan ?", 380, True)]
    for i, (t, x, right) in enumerate(msgs):
        a = reels.ease((lt - 0.3 - i * 0.3) / 0.3)
        if a <= 0:
            continue
        lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
        ld = ImageDraw.Draw(lay)
        tw = ld.textlength(t, font=fb)
        by0 = 420 + i * 150
        bx0 = (900 - tw - 60) if right else x
        ld.rounded_rectangle((bx0, by0, bx0 + tw + 60, by0 + 84), 32, fill=BLUE if right else WHITE)
        ld.text((bx0 + 30, by0 + 42), t, font=fb, fill=WHITE if right else INK, anchor="lm")
        with_alpha(im, lay, a)
    fade_text(im, (80, 1500), "Tout le monde écrit à tout le monde.", font("Bold", 42), RED, 920, (lt - 1.8) / 0.35, align="center")
    return im


def av_apres(lt, dur):
    im = BN()
    header(im)
    pill(ImageDraw.Draw(im), (80, 270), "AVEC CONTACT CHANTIER", font("Bold", 24), YEL, NAVY)
    y = fade_text(im, (80, 360), "Chaque signalement, sur le plan, dans le bon lot.", font("ExtraBold", 54), WHITE, 920, lt / 0.35, hl={"bon", "lot."})
    box = (60, y + 50, PW - 60, y + 50 + 560)
    prog = [(lt - 0.6 - i * 0.35) / 0.3 for i in range(4)]
    posts.plan_scene(im, box, prog=prog, r=34)
    fade_text(im, (80, box[3] + 60), "Une seule discussion claire, par chantier.", font("Bold", 38), YEL, 920, (lt - 2.1) / 0.35)
    return im


def reel_avant_apres():
    render(f"{PRE}_reel_avant-apres-whatsapp", [(2.8, av_hook), (3.8, av_avant), (4.0, av_apres), (3.4, cta_scene)])


if __name__ == "__main__":
    which = sys.argv[1]
    if which == "posts":
        plan_a_jour(); myth_whatsapp()
    elif which == "reel1":
        reel_lien_sms()
    elif which == "reel2":
        reel_avant_apres()
    elif which == "stills":
        for nm, fn, t in [("st_smshook", sms_hook, 2.6), ("st_smsrecoit", sms_recoit, 3.6), ("st_smscoche", sms_coche, 3.4),
                           ("st_avhook", av_hook, 2.6), ("st_avavant", av_avant, 3.4), ("st_avapres", av_apres, 3.6)]:
            reels.still(nm, fn, t)
