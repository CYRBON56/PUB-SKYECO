"""Avis Pro — contenus de la session du 02/12/2026.
Usage : python3 s2026_12_02.py <dossier_sortie> [stills|all]
- R1 reel restaurants « l'avis 1 étoile sans réponse » (07/12)
- P1 carrousel restaurants/hôtels « 3 erreurs dans les réponses aux avis » (13/12)
- R2 reel artisans « un avis arrive pendant le chantier » (15/12)
- P2 post artisans « audit gratuit de votre fiche » (17/12)
Exemples d'avis volontairement fictifs et marqués « EXEMPLE ».
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *

OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/ap"
MODE = sys.argv[2] if len(sys.argv) > 2 else "stills"
os.makedirs(OUT, exist_ok=True)
D = "2026-12-02"
W, H = 1080, 1920
X0, CW = 90, 870  # zone sûre reels : x 90..960, y < 1550

# ---------------------------------------------------------------- R1 restaurants
NEG = "Attente beaucoup trop longue, plat arrivé tiède. Déçu de la soirée."
REP = ("Bonjour, merci d'avoir pris le temps de nous écrire. Nous sommes sincèrement désolés "
       "pour l'attente et pour ce plat servi tiède. Ce n'est pas l'accueil que nous voulons offrir. "
       "Nous serions heureux de vous recevoir à nouveau. L'équipe du restaurant")


def r1_s1(t, T):
    im = bg_dark(W, H)
    d = ImageDraw.Draw(im)
    brand(im, X0, 200, 40)
    k = pop(t / 0.5)
    if k > 0:
        lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
        ld = ImageDraw.Draw(lay)
        r = 56 * k
        for i in range(5):
            star(ld, 175 + i * 150, 470, r, OR if i == 0 else (255, 255, 255, 60))
        im.alpha_composite(lay)
    def txt(lay, oy):
        ld = ImageDraw.Draw(lay)
        y = text_block(ld, (X0, 640 + oy), "Ce 1 étoile, vos futurs clients le lisent avant de réserver.",
                       font("ExtraBold", 84), WHITE, CW, lh=1.12, hl={"1", "étoile,"})
    slide_in(im, txt, (t - 0.2) / 0.6)
    def sub(lay, oy):
        ld = ImageDraw.Draw(lay)
        text_block(ld, (X0, 1120 + oy), "Et ce qu'ils regardent surtout : votre réponse.", font("SemiBold", 48), (190, 215, 230), CW)
    slide_in(im, sub, (t - 1.1) / 0.6)
    return im


def r1_s2(t, T):
    im = bg_light(W, H)
    d = ImageDraw.Draw(im)
    brand(im, X0, 160, 36, dark=False)
    text_block(d, (X0, 270), "Sans réponse, c'est le silence qu'on retient.", font("ExtraBold", 66), BLEU, CW, lh=1.12)
    def rc(lay, oy):
        b = review_card(lay, X0, 560 + oy, CW, 1, NEG, fs=38)
    slide_in(im, rc, t / 0.5)
    if t > 1.2:
        k = pop((t - 1.2) / 0.4)
        d = ImageDraw.Draw(im)
        if k > 0.05:
            f = font("Bold", int(34 * min(1, k)))
            pill(d, (X0 + CW / 2, 1000), "Toujours sans réponse", f, ROUGE, WHITE, anchor="c", padx=30, pady=16)
    def q(lay, oy):
        ld = ImageDraw.Draw(lay)
        text_block(ld, (X0, 1150 + oy), "Le prochain client lit l'avis… et passe au restaurant d'à côté.", font("SemiBold", 46), GRIS, CW)
    slide_in(im, q, (t - 2.0) / 0.6)
    return im


def r1_s3(t, T):
    im = bg_light(W, H)
    d = ImageDraw.Draw(im)
    brand(im, X0, 160, 36, dark=False)
    text_block(d, (X0, 260), "Avec Avis Pro, une réponse calme et soignée :", font("ExtraBold", 56), BLEU, CW, lh=1.12)
    review_card(im, X0, 420, CW, 1, NEG, fs=32, sh=False)
    n = int(len(REP) * ease(t / 3.2))
    reply_card(im, X0, 760, CW, REP, chars=n, fs=33)
    if t > 3.3:
        def ok(lay, oy):
            ld = ImageDraw.Draw(lay)
            check_icon(ld, X0 + 30, 1440 + oy, 30)
            ld.text((X0 + 80, 1440 + oy), "Avis négatif : vous validez par SMS", font=font("Bold", 38), fill=BLEU, anchor="lm")
        slide_in(im, ok, (t - 3.3) / 0.5)
    return im


def r1_s4(t, T):
    im = bg_dark(W, H)
    d = ImageDraw.Draw(im)
    brand(im, X0, 200, 40)
    text_block(d, (X0, 330), "Vos avis Google, gérés pour vous.", font("ExtraBold", 76), WHITE, CW, lh=1.1, hl={"gérés"})
    items = ["Une réponse à chaque avis", "Alerte et validation par SMS des avis négatifs", "Un bilan clair chaque mois"]
    for i, s in enumerate(items):
        def it(lay, oy, s=s, i=i):
            ld = ImageDraw.Draw(lay)
            y = 700 + i * 200 + oy
            check_icon(ld, X0 + 36, y + 30, 36)
            text_block(ld, (X0 + 100, y), s, font("Bold", 46), WHITE, CW - 100, lh=1.15)
        slide_in(im, it, (t - 0.3 - i * 0.45) / 0.5)
    return im


def cta(t, T, sub="Audit gratuit de votre fiche Google en 48 h"):
    im = bg_dark(W, H)
    d = ImageDraw.Draw(im)
    k = pop(t / 0.5)
    lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
    ld = ImageDraw.Draw(lay)
    for i in range(5):
        star(ld, 255 + i * 142, 420, 50 * max(0, k), OR)
    im.alpha_composite(lay)
    brand(im, 0, 0, 1) if False else None
    f = font("ExtraBold", 64)
    # marque centrée
    tmp = ImageDraw.Draw(im)
    wb = tmp.textlength("Skyeco · Avis Pro", font=f)
    brand(im, int(525 - wb / 2), 560, 64)
    text_block(d, (X0, 720), sub, font("SemiBold", 50), (200, 222, 235), CW, align="center")
    def b(lay, oy):
        ld = ImageDraw.Draw(lay)
        ld.rounded_rectangle((X0 + 20, 1000 + oy, X0 + CW - 20, 1150 + oy), 75, fill=VERT)
        ld.text((525, 1075 + oy), "skyeco.fr/avis-pro", font=font("ExtraBold", 62), fill=WHITE, anchor="mm")
    slide_in(im, b, (t - 0.4) / 0.5)
    text_block(d, (X0, 1220), "Sans engagement · aucun mot de passe à donner", font("Medium", 36), (170, 195, 210), CW, align="center")
    return im


R1 = [(2.8, r1_s1), (3.4, r1_s2), (4.6, r1_s3), (2.8, r1_s4), (3.0, cta)]

# ---------------------------------------------------------------- R2 artisans
POS = "Chantier propre, délais tenus, équipe à l'écoute. Je recommande !"
REP2 = ("Merci beaucoup Sophie ! Ravis que la rénovation de votre salle de bains vous plaise. "
        "Toute l'équipe vous remercie pour votre confiance.")


def r2_s1(t, T):
    im = bg_dark(W, H)
    d = ImageDraw.Draw(im)
    brand(im, X0, 200, 40)
    def a(lay, oy):
        ld = ImageDraw.Draw(lay)
        text_block(ld, (X0, 420 + oy), "Vous êtes sur le chantier.", font("ExtraBold", 88), WHITE, CW, lh=1.1)
    slide_in(im, a, t / 0.5)
    def b(lay, oy):
        ld = ImageDraw.Draw(lay)
        text_block(ld, (X0, 700 + oy), "Un client laisse un avis Google.", font("ExtraBold", 88), OR, CW, lh=1.1)
    slide_in(im, b, (t - 0.7) / 0.5)
    def c(lay, oy):
        ld = ImageDraw.Draw(lay)
        text_block(ld, (X0, 1020 + oy), "Qui lui répond ?", font("SemiBold", 56), (200, 222, 235), CW)
    slide_in(im, c, (t - 1.4) / 0.5)
    return im


def step_head(d, n, title):
    d.ellipse((X0, 300, X0 + 84, 384), fill=VERT)
    d.text((X0 + 42, 342), str(n), font=font("ExtraBold", 48), fill=WHITE, anchor="mm")
    text_block(d, (X0 + 110, 300), title, font("ExtraBold", 54), BLEU, CW - 110, lh=1.1)


def r2_s2(t, T):
    im = bg_light(W, H)
    d = ImageDraw.Draw(im)
    brand(im, X0, 160, 36, dark=False)
    step_head(d, 1, "L'avis est repéré tout de suite")
    def rc(lay, oy):
        review_card(lay, X0, 560 + oy, CW, 5, POS, who="Sophie (exemple)", fs=38)
    slide_in(im, rc, (t - 0.2) / 0.5)
    def r(lay, oy):
        ld = ImageDraw.Draw(lay)
    if t > 1.0:
        step_txt = "2  Réponse personnalisée : prénom du client, chantier réalisé"
        def s2(lay, oy):
            ld = ImageDraw.Draw(lay)
            n = int(len(REP2) * ease((t - 1.0) / 1.8))
            reply_card(lay, X0, 960 + oy, CW, REP2, title="Réponse publiée en votre nom", chars=n, fs=34)
        slide_in(im, s2, (t - 1.0) / 0.4)
    return im


def phone_sms(im, x, y, w, h, t):
    d = ImageDraw.Draw(im)
    shadow(im, (x, y, x + w, y + h), 60)
    d.rounded_rectangle((x, y, x + w, y + h), 60, fill=(25, 30, 38))
    d.rounded_rectangle((x + 18, y + 18, x + w - 18, y + h - 18), 46, fill=(240, 243, 246))
    d.rounded_rectangle((x + w / 2 - 70, y + 34, x + w / 2 + 70, y + 56), 11, fill=(25, 30, 38))
    d.text((x + w / 2, y + 100), "SMS · Skyeco Avis Pro", font=font("SemiBold", 26), fill=GRIS, anchor="mm")
    msg = "Nouvel avis 2★ reçu. Réponse proposée prête. Répondez OK pour publier ou MODIF pour la changer."
    def bub(lay, oy):
        ld = ImageDraw.Draw(lay)
        f = font("Medium", 33)
        ls = wrap(ld, msg, f, w - 150)
        bh = len(ls) * 44 + 50
        ld.rounded_rectangle((x + 45, y + 150 + oy, x + w - 70, y + 150 + bh + oy), 30, fill=WHITE)
        for i, l in enumerate(ls):
            ld.text((x + 75, y + 175 + i * 44 + oy), l, font=f, fill=INK)
    slide_in(im, bub, t / 0.4, dy=30)
    if t > 1.3:
        def me(lay, oy):
            ld = ImageDraw.Draw(lay)
            ld.rounded_rectangle((x + w - 230, y + 460 + oy, x + w - 50, y + 540 + oy), 30, fill=VERT)
            ld.text((x + w - 140, y + 500 + oy), "OK", font=font("ExtraBold", 40), fill=WHITE, anchor="mm")
        slide_in(im, me, (t - 1.3) / 0.3, dy=20)
    if t > 2.0:
        def done(lay, oy):
            ld = ImageDraw.Draw(lay)
            check_icon(ld, x + 90, y + 640 + oy, 30)
            ld.text((x + 135, y + 640 + oy), "Réponse publiée", font=font("Bold", 34), fill=VERT, anchor="lm")
        slide_in(im, done, (t - 2.0) / 0.4, dy=20)


def r2_s3(t, T):
    im = bg_light(W, H)
    d = ImageDraw.Draw(im)
    brand(im, X0, 160, 36, dark=False)
    step_head(d, 2, "Avis de 3 étoiles ou moins ? Vous validez par SMS")
    phone_sms(im, 190, 560, 670, 800, t - 0.3)
    return im


def r2_s4(t, T):
    im = bg_light(W, H)
    d = ImageDraw.Draw(im)
    brand(im, X0, 160, 36, dark=False)
    step_head(d, 3, "Chaque mois, un bilan clair par mail")
    def c(lay, oy):
        card(lay, (X0, 560 + oy, X0 + CW, 1330 + oy), 32)
        ld = ImageDraw.Draw(lay)
        ld.text((X0 + 50, 610 + oy), "Bilan du mois", font=font("Bold", 40), fill=BLEU)
        pill(ld, (X0 + CW - 230, 610 + oy), "EXEMPLE", font("Bold", 22), FOND, GRIS, padx=18, pady=8)
        rows = [("4,8 ★", "note moyenne"), ("+7", "nouveaux avis"), ("100 %", "avis répondus")]
        for i, (a, b) in enumerate(rows):
            yy = 720 + i * 190 + oy
            ld.text((X0 + 50, yy), a, font=font("ExtraBold", 84), fill=VERT if i == 2 else BLEU)
            ld.text((X0 + 400, yy + 46), b, font=font("SemiBold", 40), fill=GRIS, anchor="lm")
    slide_in(im, c, (t - 0.2) / 0.5)
    return im


def r2_cta(t, T):
    return cta(t, T, sub="Dès 29 € HT/mois.\nSans engagement.")


R2 = [(2.8, r2_s1), (3.6, r2_s2), (3.4, r2_s3), (2.6, r2_s4), (3.2, r2_cta)]

# ---------------------------------------------------------------- P1 carrousel 3 erreurs (1080x1350)
PW, PH = 1080, 1350


def p1_cover():
    im = bg_dark(PW, PH)
    d = ImageDraw.Draw(im)
    brand(im, 80, 90, 40)
    stars(d, 80, 260, 34, 5, gap=84)
    y = text_block(d, (80, 380), "3 erreurs dans vos réponses aux avis Google", font("ExtraBold", 92), WHITE, 920, lh=1.08, hl={"3", "erreurs"})
    text_block(d, (80, y + 40), "Restaurants, hôtels : vos futurs clients les lisent avant de réserver.", font("SemiBold", 44), (190, 215, 230), 900)
    pill(d, (80, 1200), "Glissez →", font("Bold", 34), VERT, WHITE)
    return im


def p1_err(n, title, bad, good, why):
    im = bg_light(PW, PH)
    d = ImageDraw.Draw(im)
    brand(im, 80, 70, 34, dark=False)
    d.text((80, 160), f"Erreur n°{n}", font=font("Bold", 38), fill=ROUGE)
    y = text_block(d, (80, 215), title, font("ExtraBold", 66), BLEU, 920, lh=1.1)
    y += 30
    for icon, label, txt, col in [(cross_icon, "À éviter", bad, ROUGE), (check_icon, "À faire", good, VERT)]:
        ft = font("Medium", 36)
        ls = wrap(d, txt, ft, 920 - 130)
        h = 70 + len(ls) * 48 + 40
        card(im, (80, y, 1000, y + h), 28)
        d = ImageDraw.Draw(im)
        icon(d, 140, y + 55, 28)
        d.text((190, y + 55), label, font=font("Bold", 34), fill=col, anchor="lm")
        for i, l in enumerate(ls):
            d.text((120, y + 100 + i * 48), l, font=ft, fill=INK)
        y += h + 30
    text_block(d, (80, y + 10), why, font("SemiBold", 34), GRIS, 920)
    assert y + 10 + 3 * 45 < PH - 40, "débordement"
    return im


def p1_cta():
    im = bg_dark(PW, PH)
    d = ImageDraw.Draw(im)
    brand(im, 80, 90, 40)
    y = text_block(d, (80, 260), "Pas le temps de répondre le soir après le service ?", font("ExtraBold", 76), WHITE, 920, lh=1.1)
    y = text_block(d, (80, y + 30), "Avis Pro répond à chaque avis Google à votre place, dans votre ton. Les avis de 3 étoiles ou moins vous sont soumis par SMS avant publication.",
                   font("Medium", 40), (200, 222, 235), 920, lh=1.3)
    d.rounded_rectangle((80, y + 60, 1000, y + 200), 70, fill=VERT)
    d.text((540, y + 130), "skyeco.fr/avis-pro", font=font("ExtraBold", 60), fill=WHITE, anchor="mm")
    text_block(d, (80, y + 250), "Audit gratuit de votre fiche en 48 h", font("Bold", 40), OR, 920, align="center")
    return im


P1 = [
    p1_cover,
    lambda: p1_err(1, "Laisser un avis sans réponse",
                   "Ignorer l'avis négatif en espérant qu'il passe inaperçu.",
                   "Répondre vite, poliment, même quand l'avis fait mal.",
                   "Le silence laisse le client mécontent avoir le dernier mot."),
    lambda: p1_err(2, "Se justifier ou contre-attaquer",
                   "« C'est faux, vous êtes arrivé en retard et vous n'avez rien dit sur place. »",
                   "« Merci pour votre retour. Nous sommes désolés de cette soirée et serions heureux de vous accueillir à nouveau. »",
                   "La réponse s'adresse surtout aux futurs clients qui la lisent."),
    lambda: p1_err(3, "Le copier-coller pour tout le monde",
                   "« Merci pour votre avis ! » sous chaque commentaire, à l'identique.",
                   "Un mot personnalisé : le prénom, le plat, la chambre, le détail cité.",
                   "Une réponse sur mesure montre qu'un vrai humain vous lit."),
    p1_cta,
]

# ---------------------------------------------------------------- P2 audit gratuit (artisans)


def p2():
    im = bg_light(PW, PH)
    d = ImageDraw.Draw(im)
    brand(im, 80, 70, 36, dark=False)
    y = text_block(d, (80, 170), "Combien d'avis sans réponse sur votre fiche Google ?", font("ExtraBold", 76), BLEU, 920, lh=1.08)
    y = text_block(d, (80, y + 20), "Artisans, entreprises du bâtiment : faites le point gratuitement.", font("SemiBold", 40), GRIS, 920)
    y += 40
    card(im, (80, y, 1000, y + 470), 32)
    d = ImageDraw.Draw(im)
    d.text((130, y + 50), "Votre audit gratuit en 48 h", font=font("ExtraBold", 46), fill=BLEU)
    items = ["Votre note moyenne", "Le nombre d'avis sans réponse", "Votre position face aux concurrents du secteur"]
    for i, s in enumerate(items):
        yy = y + 145 + i * 105
        check_icon(d, 160, yy + 30, 30)
        text_block(d, (215, yy + 2), s, font("Bold", 40), INK, 740)
    y += 470 + 40
    d.rounded_rectangle((80, y, 1000, y + 130), 65, fill=VERT)
    d.text((540, y + 65), "skyeco.fr/avis-pro", font=font("ExtraBold", 56), fill=WHITE, anchor="mm")
    text_block(d, (80, y + 160), "Il suffit du nom de votre entreprise.", font("Medium", 36), GRIS, 920, align="center")
    assert y + 210 < PH - 30
    return im


if __name__ == "__main__":
    ctl = os.path.join(OUT, "ctl")
    os.makedirs(ctl, exist_ok=True)
    for i, f in enumerate(P1, 1):
        f().convert("RGB").save(f"{OUT}/{D}_ap_3-erreurs_{i}.jpg", quality=92)
    p2().convert("RGB").save(f"{OUT}/{D}_ap_audit-gratuit.jpg", quality=92)
    print(stills(R1, f"{ctl}/r1", [0.4, 10.7, 16.5]))
    print(stills(R2, f"{ctl}/r2", [0.4, 9.5, 12.0, 15.5]))
    if MODE == "all":
        render(f"{OUT}/{D}_ap_reel_avis-sans-reponse.mp4", R1)
        render(f"{OUT}/{D}_ap_reel_avis-chantier.mp4", R2)
    print("ok")
