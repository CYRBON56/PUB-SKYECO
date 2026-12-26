// balise-google.js — 26/12/2026. Même fichier dans salesflow-ecosky et pub-skyeco.
// Suivi Google Ads avec accord : rien n'est chargé chez Google tant que le visiteur n'a pas accepté.
// Le bandeau ne s'affiche qu'aux visiteurs venus de Google (les autres ne sont pas suivis, donc pas dérangés).
(function () {
  var ID = "AW-17738090056", DEVIS = ID + "/nQbeCM67u9UdEMiMl4pC", VALEUR = 15;
  var CLE = "skyeco_cookie_consent", MOIS6 = 182 * 86400000, charge = false;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  window.gtag("js", new Date()); window.gtag("config", ID); // reste sur la page tant que la balise n'est pas chargée

  function lire() {
    try {
      var c = JSON.parse(localStorage.getItem(CLE) || "null");
      return c && c.niveau && Date.now() - new Date(c.date).getTime() < MOIS6 ? c.niveau : null;
    } catch (e) { return null; }
  }
  function charger() {
    if (charge) return; charge = true;
    var s = document.createElement("script"); s.async = true; s.src = "https://www.googletagmanager.com/gtag/js?id=" + ID;
    document.head.appendChild(s);
  }
  function effacer() { // retrait de l'accord : on supprime les cookies Google Ads
    document.cookie.split(";").forEach(function (c) {
      var n = c.split("=")[0].trim();
      if (!/^_gcl_|^_gac_/.test(n)) return;
      var h = location.hostname.split(".");
      for (var i = 0; i < h.length - 1; i++) document.cookie = n + "=; Max-Age=0; path=/; domain=." + h.slice(i).join(".");
      document.cookie = n + "=; Max-Age=0; path=/";
    });
  }
  function choisir(niveau) {
    var avant = lire();
    try { localStorage.setItem(CLE, JSON.stringify({ niveau: niveau, date: new Date().toISOString() })); } catch (e) {}
    fermer();
    if (niveau === "tous") charger();
    else if (avant === "tous" || charge) { effacer(); location.reload(); return; }
    lien();
  }
  var boite = null, bouton = null;
  function fermer() { if (boite) { boite.remove(); boite = null; document.documentElement.style.removeProperty("--bandeau"); } }
  function bandeau() {
    if (boite) return;
    if (bouton) { bouton.remove(); bouton = null; }
    var page = /(^|\.)skyeco\.fr$/.test(location.hostname) ? "/politique-confidentialite.html" : "/confidentialite.html";
    var b = "flex:1;min-width:96px;padding:9px 12px;font:700 14px system-ui,sans-serif;border-radius:8px;border:1px solid #fff;background:#fff;color:#14202B;cursor:pointer";
    boite = document.createElement("div"); boite.id = "skyeco-cookies"; boite.setAttribute("role", "region"); boite.setAttribute("aria-label", "Choix des cookies");
    boite.style.cssText = "position:fixed;left:0;right:0;bottom:0;z-index:99999;background:#14202B;color:#fff;font:13px/1.35 system-ui,sans-serif;padding:9px 14px calc(9px + env(safe-area-inset-bottom));box-shadow:0 -6px 24px rgba(0,0,0,.25)";
    boite.innerHTML = '<div style="max-width:760px;margin:0 auto"><p style="margin:0 0 7px;color:#fff;font-size:13px">Un cookie Google Ads pour savoir si notre annonce est utile ? <a href="' + page + '" style="color:#FFCB2E">En savoir plus</a></p>' +
      '<div style="display:flex;gap:10px"><button type="button" data-c="essentiel" style="' + b + '">Refuser</button><button type="button" data-c="tous" style="' + b + '">Accepter</button></div></div>';
    boite.addEventListener("click", function (e) { var c = e.target.getAttribute && e.target.getAttribute("data-c"); if (c) choisir(c); });
    document.body.appendChild(boite);
    document.documentElement.style.setProperty("--bandeau", boite.offsetHeight + "px"); // les pages remontent leur barre du bas
  }
  function lien() { // pour changer d'avis à tout moment
    if (bouton || !document.body) return;
    bouton = document.createElement("button"); bouton.type = "button"; bouton.textContent = "Gérer les cookies"; bouton.id = "skyeco-cookies-lien";
    bouton.style.cssText = "display:block;margin:10px auto 96px;background:none;border:0;padding:8px;font:13px system-ui,sans-serif;color:inherit;opacity:.75;text-decoration:underline;cursor:pointer";
    bouton.onclick = bandeau; document.body.appendChild(bouton);
  }
  window.cookiesSkyeco = bandeau;
  // À appeler seulement quand la demande est bien enregistrée. Sans accord, rien ne part.
  window.conversionDevis = function () { window.gtag("event", "conversion", { send_to: DEVIS, value: VALEUR, currency: "EUR" }); };

  function demarrer() {
    var n = lire(), q = new URLSearchParams(location.search);
    if (n === "tous") { charger(); lien(); return; }
    if (n) { lien(); return; }
    if (q.get("gclid") || q.get("gbraid") || q.get("wbraid") || /^google/i.test(q.get("utm_source") || "")) bandeau();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", demarrer); else demarrer();
})();
