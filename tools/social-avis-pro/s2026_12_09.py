"""Avis Pro — contenus de la session du 09/12/2026.
Usage : python3 s2026_12_09.py <dossier_sortie> [stills|all]
- R3 reel restaurants/hôtels « fin de service, un avis tombe » (22/12)
- P3 carrousel restaurants/hôtels « avis injuste : comment répondre » (23/12)
Exemples d'avis volontairement fictifs et marqués « EXEMPLE ».
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
from s2026_12_02 import phone_sms, cta, X0, CW, W, H

OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/ap"
MODE = sys.argv[2] if len(sys.argv) > 2 else "stills"
os.makedirs(OUT, exist_ok=True)
D = "2026-12-09"

NEG = "Bon emplacement, mais longue attente au petit-déjeuner et accueil un peu froid."


def r3_s1(t, T):
    im = bg_dark(W, H)
    d = ImageDraw.Draw(im)
    brand(im, X0, 200, 40)
    def a(lay, oy):
        ld = ImageDraw.Draw(lay)
        text_block(ld, (X0, 470 + oy), "23 h 40.", font("ExtraBold", 150), OR, CW, lh=1.05)
    slide_in(im, a, t / 0.4)
    def b(lay, oy):
        ld = ImageDraw.Draw(lay)
        text_block(ld, (X0, 760 + oy), "Fin de service. Un avis 2 étoiles vient de tomber.", font("ExtraBold", 74), WHITE, CW, lh=1.12, hl={"2", "étoiles"})
    slide_in(im, b, (t - 0.4) / 0.5)
    return im


def r3_s2(t, T):
    im = bg_light(W, H)
    d = ImageDraw.Draw(im)
    brand(im, X0, 160, 36, dark=False)
    text_block(d, (X0, 270), "Demain matin : qui répond ? Et avec quels mots ?", font("ExtraBold", 62), BLEU, CW, lh=1.12)
    def rc(lay, oy):
        review_card(lay, X0, 600 + oy, CW, 2, NEG, fs=38)
    slide_in(im, rc, t / 0.5)
    def q(lay, oy):
        ld = ImageDraw.Draw(lay)
        text_block(ld, (X0, 1130 + oy), "Entre le service, les fournisseurs et la compta… pas le temps.", font("SemiBold", 46), GRIS, CW)
    slide_in(im, q, (t - 1.3) / 0.6)
    return im


def r3_s3(t, T):
    im = bg_light(W, H)
    d = ImageDraw.Draw(im)
    brand(im, X0, 160, 36, dark=False)
    d.ellipse((X0, 300, X0 + 84, 384), fill=VERT)
    d.text((X0 + 42, 342), "✓", font=font("ExtraBold", 44), fill=WHITE, anchor="mm")
    text_block(d, (X0 + 110, 300), "Avec Avis Pro : réponse prête, vous validez par SMS", font("ExtraBold", 50), BLEU, CW - 110, lh=1.1)
    phone_sms(im, 190, 600, 670, 800, t - 0.3)
    return im


def r3_s4(t, T):
    im = bg_dark(W, H)
    d = ImageDraw.Draw(im)
    brand(im, X0, 200, 40)
    text_block(d, (X0, 330), "Vos avis Google, gérés pour vous.", font("ExtraBold", 76), WHITE, CW, lh=1.1, hl={"gérés"})
    items = ["Chaque avis repéré dès son arrivée", "Réponse personnalisée, dans votre ton", "Vous gardez la main sur les avis sensibles"]
    for i, s in enumerate(items):
        def it(lay, oy, s=s, i=i):
            ld = ImageDraw.Draw(lay)
            y = 700 + i * 200 + oy
            check_icon(ld, X0 + 36, y + 30, 36)
            text_block(ld, (X0 + 100, y), s, font("Bold", 46), WHITE, CW - 100, lh=1.15)
        slide_in(im, it, (t - 0.3 - i * 0.45) / 0.5)
    return im


R3 = [(2.8, r3_s1), (3.4, r3_s2), (3.8, r3_s3), (2.8, r3_s4), (3.0, cta)]

PW, PH = 1080, 1350
BAD = "Un avis qui vous semble injuste : le client se trompe de restaurant, d'horaire, de jour."
REP = ("Bonjour, merci pour votre message. Nous sommes désolés que votre venue ne se soit pas passée comme prévu. "
       "Nous vous invitons à nous contacter directement pour comprendre ce qui s'est passé. L'équipe")


def p3_cover():
    im = bg_dark(PW, PH)
    d = ImageDraw.Draw(im)
    brand(im, 80, 90, 40)
    stars(d, 80, 260, 34, 1, gap=84)
    y = text_block(d, (80, 380), "Avis injuste sur votre fiche Google\u00a0?", font("ExtraBold", 96), WHITE, 920, lh=1.08, hl={"injuste"})
    text_block(d, (80, y + 40), "Ne répondez pas à chaud. Voici comment faire.", font("SemiBold", 46), (190, 215, 230), 900)
    pill(d, (80, 1200), "Glissez →", font("Bold", 34), VERT, WHITE)
    return im


def p3_example():
    im = bg_light(PW, PH)
    d = ImageDraw.Draw(im)
    brand(im, 80, 70, 34, dark=False)
    y = text_block(d, (80, 160), "Exemple : une réponse calme, sans se justifier", font("ExtraBold", 58), BLEU, 920, lh=1.1)
    yb = review_card(im, 80, y + 30, 920, 1, "Restaurant fermé quand nous sommes arrivés. Très déçus, à éviter.", who="Client (exemple)", fs=34)
    yr = reply_card(im, 80, yb + 30, 920, REP, title="Réponse de l'établissement (exemple)", fs=32)
    assert yr < PH - 40, yr
    return im


def p3_rules():
    im = bg_light(PW, PH)
    d = ImageDraw.Draw(im)
    brand(im, 80, 70, 34, dark=False)
    y = text_block(d, (80, 160), "3 réflexes avant de répondre", font("ExtraBold", 68), BLEU, 920, lh=1.1) + 30
    rules = [("1", "Attendre quelques heures", "Une réponse écrite à chaud sonne souvent mal."),
             ("2", "Rester factuel et poli", "Pas d'accusation, pas de justification en détail."),
             ("3", "Écrire pour ceux qui lisent", "Votre réponse s'adresse aux futurs clients, pas seulement à l'auteur de l'avis.")]
    for n, t1, t2 in rules:
        ft = font("Medium", 34)
        ls = wrap(d, t2, ft, 920 - 150)
        h = 50 + 56 + len(ls) * 44 + 36
        card(im, (80, y, 1000, y + h), 28)
        d = ImageDraw.Draw(im)
        d.ellipse((115, y + 38, 175, y + 98), fill=VERT)
        d.text((145, y + 68), n, font=font("ExtraBold", 36), fill=WHITE, anchor="mm")
        d.text((200, y + 68), t1, font=font("ExtraBold", 40), fill=BLEU, anchor="lm")
        for i, l in enumerate(ls):
            d.text((200, y + 118 + i * 44), l, font=ft, fill=INK)
        y += h + 28
    assert y < PH - 40, y
    return im


def p3_cta():
    im = bg_dark(PW, PH)
    d = ImageDraw.Draw(im)
    brand(im, 80, 90, 40)
    y = text_block(d, (80, 260), "Pas le temps le soir ? On répond à votre place.", font("ExtraBold", 80), WHITE, 920, lh=1.1)
    y = text_block(d, (80, y + 30), "Avis Pro répond à chaque avis Google, dans votre ton. Les avis de 3 étoiles ou moins vous sont soumis par SMS avant publication.",
                   font("Medium", 40), (200, 222, 235), 920, lh=1.3)
    d.rounded_rectangle((80, y + 60, 1000, y + 200), 70, fill=VERT)
    d.text((540, y + 130), "skyeco.fr/avis-pro", font=font("ExtraBold", 60), fill=WHITE, anchor="mm")
    text_block(d, (80, y + 250), "Audit gratuit de votre fiche en 48 h", font("Bold", 40), OR, 920, align="center")
    assert y + 300 < PH - 40
    return im


P3 = [p3_cover, p3_example, p3_rules, p3_cta]

if __name__ == "__main__":
    ctl = os.path.join(OUT, "ctl")
    os.makedirs(ctl, exist_ok=True)
    for i, f in enumerate(P3, 1):
        f().convert("RGB").save(f"{OUT}/{D}_ap_avis-injuste_{i}.jpg", quality=92)
    print(stills(R3, f"{ctl}/r3", [0.5, 1.9, 4.5, 8.5, 11.5, 14.4]))
    if MODE == "all":
        render(f"{OUT}/{D}_ap_reel_fin-de-service.mp4", R3)
    print("ok")
