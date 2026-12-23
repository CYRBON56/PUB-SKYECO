#!/usr/bin/env python3
"""Générateur de blog statique (03/12/2026) — sans dépendance.
Usage : python3 tools/blog/build.py ecosky|skyeco   (depuis la racine du dépôt)
Articles : <BLOG>/_src/AAAA-MM-JJ-slug.md avec en tête :
---
titre: ...
description: ... (150 caractères max, pour Google)
date: AAAA-MM-JJ
---
Corps en markdown simple : ## titre, ### sous-titre, - liste, 1. liste, **gras**, [texte](lien), paragraphes.
Produit <BLOG>/<slug>.html, <BLOG>/index.html et ajoute les URL au sitemap."""
import html, json, os, re, sys, glob, datetime

SITES = {
  "ecosky": {
    "blog": "blog", "sitemap": "sitemap.xml", "base": "https://www.ecosky.fr",
    "nom": "RMS EcoSky", "titre_blog": "Conseils résine, portails et assainissement",
    "intro": "Prix, conseils et retours de chantier de RMS EcoSky, artisan à Brech (Morbihan) depuis 20 ans : résine EPDM, allées carrossables, portails, récupération d'eau de pluie et assainissement.",
    "cta": '<a class="btn" href="https://salesflow-ecosky.vercel.app/estimation.html" target="_blank" rel="noopener">Obtenir mon estimation gratuite</a>',
    "head": '<link rel="stylesheet" href="/styles.css"><link rel="manifest" href="/manifest.json"><meta name="theme-color" content="#14181A"><link rel="apple-touch-icon" href="/images/icon-192.png"><style>.post{max-width:760px;margin:0 auto;padding:56px 20px 64px}.post h2{font-size:1.45rem;margin:34px 0 10px}.post h3{font-size:1.15rem;margin:24px 0 8px}.post p,.post li{line-height:1.7;margin:10px 0}.post ul,.post ol{padding-left:22px}.post .meta{opacity:.7;font-size:.9rem;margin-top:8px}.liste{max-width:900px;margin:0 auto;padding:0 20px 64px;display:flex;flex-direction:column;gap:18px}.liste a.carte{display:block;padding:24px;border-radius:16px;text-decoration:none}</style>',
    "header": '''<header class="site"><nav class="wrap"><a href="/index.html" class="logo"><img src="/images/logo.png" alt="RMS EcoSky"></a><ul class="navlinks" id="navlinks"><li><a href="/index.html">Accueil</a></li><li><a href="/services.html">Services</a></li><li><a href="/realisations.html">Réalisations</a></li><li><a href="/blog/" class="active">Conseils</a></li><li><a href="/contact.html">Contact</a></li><li><a class="btn" href="https://salesflow-ecosky.vercel.app/estimation.html" target="_blank" rel="noopener">Devis gratuit</a></li></ul><button class="burger" id="burger" aria-label="Menu"><span></span><span></span><span></span></button></nav></header>''',
    "footer": '''<footer class="site"><div class="wrap"><div><div class="foot-logo">RMS EcoSky</div><p style="max-width:34ch;font-size:0.92rem;">Résine EPDM et aménagements extérieurs. 23 route de Corn er Hoet, 56400 Brech.</p></div><div><h4>Navigation</h4><p style="display:flex;flex-direction:column;gap:10px;"><a href="/services.html">Services</a><a href="/realisations.html">Réalisations</a><a href="/blog/">Conseils</a><a href="/faq.html">Prix et questions</a><a href="/contact.html">Contact</a></p></div><div><h4>Contact</h4><p style="display:flex;flex-direction:column;gap:10px;"><a href="mailto:infos@ecosky.fr">infos@ecosky.fr</a><a href="https://salesflow-ecosky.vercel.app/estimation.html" target="_blank" rel="noopener">Devis en ligne</a></p></div></div><div class="wrap legal"><span>© RMS EcoSky — SIRET 939 997 870 00018</span><span>APE 4399D</span></div></footer><script src="/script.js"></script>''',
    "carte_class": "resin-card",
  },
  "skyeco": {
    "blog": "public/blog", "sitemap": "public/skyeco-geo/sitemap.xml", "base": "https://www.skyeco.fr",
    "nom": "Skyeco", "titre_blog": "Le blog des artisans qui gagnent du temps",
    "intro": "Conseils concrets pour les artisans et les petites entreprises : téléphone, devis, mails, organisation et IA utile au quotidien. Par Cyrille Bon, artisan pendant 20 ans et dirigeant de Skyeco.",
    "cta": '<a class="btn" href="/">Essayer Skyeco, l\'Assistant Pro, 7 jours gratuits</a>',
    "head": '<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;600;800&display=swap" rel="stylesheet"><style>:root{--navy:#14213D;--yellow:#F5B700;--bg:#F6F7FB;--text:#1A1F2E;--muted:#5B6476;--line:#E3E6EE}*{box-sizing:border-box}body{margin:0;font-family:Manrope,system-ui,sans-serif;background:var(--bg);color:var(--text)}a{color:var(--navy)}header.site{background:var(--navy)}header.site nav{max-width:1000px;margin:0 auto;padding:14px 20px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}header.site .logo{display:flex;align-items:center;gap:10px;color:#fff;font-weight:800;text-decoration:none}header.site .liens a{color:#fff;text-decoration:none;margin-left:16px;font-weight:600}.btn{display:inline-block;background:var(--yellow);color:var(--navy);font-weight:800;padding:12px 20px;border-radius:12px;text-decoration:none}.post{max-width:760px;margin:0 auto;padding:48px 20px 64px}.post h1{font-size:2rem;line-height:1.2}.post h2{font-size:1.4rem;margin:32px 0 10px}.post h3{font-size:1.12rem;margin:22px 0 8px}.post p,.post li{line-height:1.7;margin:10px 0}.post ul,.post ol{padding-left:22px}.meta{color:var(--muted);font-size:.9rem}.cta{background:#fff;border:1px solid var(--line);border-radius:16px;padding:22px;margin-top:36px}.liste{max-width:900px;margin:0 auto;padding:0 20px 64px;display:flex;flex-direction:column;gap:16px}.carte{display:block;background:#fff;border:1px solid var(--line);border-radius:16px;padding:22px;text-decoration:none;color:var(--text)}.carte h2{margin:0 0 6px;font-size:1.2rem;color:var(--navy)}footer.site{border-top:1px solid var(--line);padding:24px 20px;text-align:center;color:var(--muted);font-size:.9rem}</style>',
    "header": '''<header class="site"><nav><a class="logo" href="/"><svg width="32" height="32" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="30" fill="#F5B700"/><path d="M13 32v4M19 27v14M25 30v8" stroke="#14213D" stroke-width="4" stroke-linecap="round"/><path d="M31 33l7 7 14-17" fill="none" stroke="#14213D" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>Skyeco</a><div class="liens"><a href="/">L'Assistant Pro</a><a href="/blog/">Blog</a></div></nav></header>''',
    "footer": '''<footer class="site">© Skyeco — <a href="/">Skyeco, l'Assistant Pro</a> · <a href="/blog/">Blog</a></footer>''',
    "carte_class": "carte",
  },
}

def insec(t):  # espaces insécables avant : ; ? ! » et après «
    return re.sub(r" ([:;?!»€])", "\u00a0\\1", t).replace("« ", "«\u00a0")

def inline(t):
    t = insec(t)
    t = html.escape(t, quote=False)
    t = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", t)
    t = re.sub(r"\[([^\]]+)\]\(([^)\s]+)\)", lambda m: f'<a href="{html.escape(m.group(2))}">{m.group(1)}</a>', t)
    return t

def md(texte):
    out, liste = [], None
    for bloc in re.split(r"\n\s*\n", texte.strip()):
        lignes = [l.rstrip() for l in bloc.strip().split("\n")]
        if all(re.match(r"^\s*[-*] ", l) for l in lignes):
            out.append("<ul>" + "".join(f"<li>{inline(re.sub(r'^\s*[-*] ', '', l))}</li>" for l in lignes) + "</ul>")
        elif all(re.match(r"^\s*\d+[.)] ", l) for l in lignes):
            out.append("<ol>" + "".join(f"<li>{inline(re.sub(r'^\s*\d+[.)] ', '', l))}</li>" for l in lignes) + "</ol>")
        elif len(lignes) > 2 and lignes[0].startswith("|") and re.match(r"^\|[-| :]+\|$", lignes[1]):
            cel = lambda l: [c.strip() for c in l.strip().strip("|").split("|")]
            tete = cel(lignes[0])
            out.append('<div class="tableau"><table><thead><tr>' + "".join(f"<th>{inline(c)}</th>" for c in tete) + "</tr></thead><tbody>"
                       + "".join("<tr>" + "".join(f'<td data-t="{html.escape(t)}">{inline(c)}</td>' for t, c in zip(tete, cel(l))) + "</tr>" for l in lignes[2:]) + "</tbody></table></div>")
        elif lignes[0].startswith("### "):
            out.append(f"<h3>{inline(lignes[0][4:])}</h3>" + (f"<p>{inline(' '.join(lignes[1:]))}</p>" if lignes[1:] else ""))
        elif lignes[0].startswith("## "):
            out.append(f"<h2>{inline(lignes[0][3:])}</h2>" + (f"<p>{inline(' '.join(lignes[1:]))}</p>" if lignes[1:] else ""))
        else:
            out.append(f"<p>{inline(' '.join(lignes))}</p>")
    return "\n".join(out)

MOIS = ["janvier","février","mars","avril","mai","juin","juillet","août","septembre","octobre","novembre","décembre"]
def date_fr(d):
    y, m, j = map(int, d.split("-")); return f"{j} {MOIS[m-1]} {y}"

TABLEAU = "<style>.tableau table{width:100%;border-collapse:collapse;font-size:.95rem;background:#fff}.tableau th,.tableau td{border:1px solid var(--line);padding:10px;text-align:left;vertical-align:top}.tableau th{background:var(--navy);color:#fff}@media(max-width:640px){.tableau thead{display:none}.tableau tr{display:block;margin:0 0 12px;border:1px solid var(--line);border-radius:12px;padding:8px 12px}.tableau td{display:block;border:0;padding:4px 0}.tableau td:first-child{font-weight:800}.tableau td:not(:first-child)::before{content:attr(data-t) ' : ';color:var(--muted)}}</style>"

def cta(S, m):  # en-tête facultatif : cta_texte, cta_lien, cta_bouton
    if m.get("cta_lien") and m.get("cta_bouton"):
        return f'<div class="cta"><p><b>{html.escape(m.get("cta_texte", "Un projet ou une question ?"))}</b></p><a class="btn" href="{html.escape(m["cta_lien"])}">{html.escape(m["cta_bouton"])}</a></div>'
    return f'<div class="cta"><p><b>Un projet ou une question ?</b></p>{S["cta"]}</div>'

def page(S, titre, desc, canon, corps, ld=None):
    return f'''<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>{html.escape(titre)}</title><meta name="description" content="{html.escape(desc)}"><link rel="canonical" href="{canon}">
<meta property="og:title" content="{html.escape(titre)}"><meta property="og:description" content="{html.escape(desc)}"><meta property="og:type" content="article">
{S["head"]}{TABLEAU if "class=\"tableau\"" in corps else ""}{('<script type="application/ld+json">' + json.dumps(ld, ensure_ascii=False) + '</script>') if ld else ''}</head>
<body>{S["header"]}<main>{corps}</main>{S["footer"]}</body></html>'''

def main():
    site = sys.argv[1] if len(sys.argv) > 1 else ""
    S = SITES[site]; B = S["blog"]; os.makedirs(f"{B}/_src", exist_ok=True)
    arts = []
    for f in sorted(glob.glob(f"{B}/_src/*.md")):
        brut = open(f, encoding="utf-8").read()
        m = re.match(r"^---\n(.*?)\n---\n(.*)$", brut, re.S)
        if not m: print("ignoré (pas d'en-tête) :", f); continue
        meta = dict(re.findall(r"^(\w+):\s*(.+)$", m.group(1), re.M))
        slug = re.sub(r"^\d{4}-\d{2}-\d{2}-", "", os.path.basename(f)[:-3])
        a = {"slug": slug, "titre": meta["titre"].strip(), "desc": meta.get("description", "").strip()[:160], "date": meta["date"].strip(), "corps": m.group(2), "cta": meta}
        if a["date"] > datetime.date.today().isoformat(): print("programmé plus tard :", slug); continue
        arts.append(a)
    arts.sort(key=lambda a: a["date"], reverse=True)
    for a in arts:
        url = f'{S["base"]}/blog/{a["slug"]}.html'
        ld = {"@context": "https://schema.org", "@type": "BlogPosting", "headline": a["titre"], "description": a["desc"], "datePublished": a["date"], "author": {"@type": "Person", "name": "Cyrille Bon"}, "publisher": {"@type": "Organization", "name": S["nom"]}, "mainEntityOfPage": url}
        corps = f'<article class="post"><p class="meta"><a href="/blog/">← Tous les articles</a></p><h1>{html.escape(insec(a["titre"]))}</h1><p class="meta">Par Cyrille Bon · {date_fr(a["date"])}</p>{md(a["corps"])}{cta(S, a["cta"])}</article>'
        open(f'{B}/{a["slug"]}.html', "w", encoding="utf-8").write(page(S, f'{a["titre"]} | {S["nom"]}', a["desc"], url, corps, ld))
    cartes = "".join(f'<a class="carte {S["carte_class"]}" href="/blog/{a["slug"]}.html"><h2>{html.escape(a["titre"])}</h2><p class="meta">{date_fr(a["date"])}</p><p>{html.escape(a["desc"])}</p></a>' for a in arts) or "<p>Premiers articles très bientôt.</p>"
    idx = f'<section class="post"><h1>{html.escape(S["titre_blog"])}</h1><p>{html.escape(S["intro"])}</p></section><section class="liste">{cartes}</section>'
    open(f"{B}/index.html", "w", encoding="utf-8").write(page(S, f'{S["titre_blog"]} | {S["nom"]}', S["intro"][:160], f'{S["base"]}/blog/', idx))
    # sitemap
    if not os.path.exists(S["sitemap"]):
        open(S["sitemap"], "w", encoding="utf-8").write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n</urlset>\n')
    if True:
        sm = open(S["sitemap"], encoding="utf-8").read()
        sm = re.sub(r'\s*<url><loc>[^<]*/blog/[^<]*</loc>.*?</url>', "", sm)
        ajout = f'\n  <url><loc>{S["base"]}/blog/</loc><lastmod>{datetime.date.today()}</lastmod><priority>0.8</priority></url>' + "".join(f'\n  <url><loc>{S["base"]}/blog/{a["slug"]}.html</loc><lastmod>{a["date"]}</lastmod><priority>0.7</priority></url>' for a in arts)
        sm = sm.replace("</urlset>", ajout + "\n</urlset>")
        open(S["sitemap"], "w", encoding="utf-8").write(sm)
    print(f"{site} : {len(arts)} article(s) publiés dans {B}/")

if __name__ == "__main__":
    main()
