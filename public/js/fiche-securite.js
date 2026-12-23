// public/js/fiche-securite.js — 23/12/2026
// Les fiches Skyeco Pro ne sont plus listables par le public : la base n'ouvre une fiche que si la
// demande porte son identifiant dans l'en-tête « x-fiche » (voir la règle fiche_demandee en base).
// Ce fichier ajoute cet en-tête tout seul aux appels existants. À charger AVANT les autres scripts.
(function () {
  var TABLES = /\/rest\/v1\/skyeco_pro_(vitrine_drafts|leads|social_posts)(\?|$)/;
  var UUID = /[?&](?:id|draft_id)=eq\.([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;
  var origine = window.fetch.bind(window);
  function nouvelId() {
    if (window.crypto.randomUUID) return window.crypto.randomUUID();
    var o = window.crypto.getRandomValues(new Uint8Array(16)); o[6] = (o[6] & 15) | 64; o[8] = (o[8] & 63) | 128;
    var h = Array.prototype.map.call(o, function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
    return h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20);
  }
  window.fetch = function (cible, options) {
    try {
      var url = typeof cible === "string" ? cible : cible instanceof URL ? cible.href : "";
      if (url && TABLES.test(url)) {
        var o = Object.assign({}, options), m = UUID.exec(url), id = m && m[1];
        // Création : l'identifiant est choisi ici pour pouvoir relire la fiche créée
        if (!id && /vitrine_drafts/.test(url) && String(o.method || "GET").toUpperCase() === "POST" && typeof o.body === "string") {
          var corps = JSON.parse(o.body), liste = Array.isArray(corps) ? corps : [corps];
          if (liste.length === 1) {
            id = liste[0].id || (liste[0].id = nouvelId());
            o.body = JSON.stringify(corps);
            // supabase-js précise la liste des colonnes envoyées
            url = url.replace(/([?&]columns=)([^&]*)/, function (t, a, b) { return /%22id%22|"id"/.test(b) ? t : a + b + "%2C%22id%22"; });
          }
        }
        if (id) {
          var h = new Headers(o.headers || {}); h.set("x-fiche", id); o.headers = h;
          return origine(url, o);
        }
      }
    } catch (e) {}
    return origine(cible, options);
  };
})();
