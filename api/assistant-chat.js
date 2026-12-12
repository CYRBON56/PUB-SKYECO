// /api/assistant-chat.js
// 16/11/2026 — Dans l'onglet "Assistant" de Skyeco l’assistant pro, l'artisan parle
// librement à l'assistant (créer un devis, modifier ou renvoyer un devis déjà
// fait, relancer un client, ou poser n'importe quelle autre question). Avant,
// seule une reconnaissance par mots-clés (quantité + prix) fonctionnait ; tout
// le reste tombait sur un message figé. Ce endpoint fait vraiment comprendre
// la demande par Claude, qui dit quoi faire (créer / modifier / envoyer /
// relancer un devis, ou simplement répondre), à partir des devis déjà
// existants transmis par la page. L'action réelle (créer la fiche, changer la
// TVA, marquer comme envoyé...) reste exécutée côté page : ce endpoint ne fait
// que comprendre et décider, il ne modifie aucune donnée lui-même.
//
// Variable d'environnement requise : ANTHROPIC_API_KEY (déjà utilisée par
// api/chat-skyeco.js et api/assistant-document-qa.js sur ce projet).
//
// Depuis le 16/11/2026 : si PENNYLANE_API_TOKEN est configuré (voir
// ./_lib/pennylane.js), une demande de modification ou d'envoi qui cite un
// client va vraiment chercher son devis dans Pennylane (sans jamais deviner
// lequel s'il y a ambiguïté) et peut vraiment changer sa TVA. L'envoi réel
// par mail ne part QUE sur confirmation explicite du bouton affiché
// (requête avec direct_envoi_pennylane), jamais directement depuis une
// phrase interprétée par l'IA.
//
// Entrée  : { message, devis: [{id,client,ville,ttc,tva,statut}], produits: [{code,name,price,unit}], siret }
//        ou { direct_envoi_pennylane:true, pennylane_id, canal, siret }
// Sortie  : { success, action, devis_id, client, ville, lignes, tva, canal, reponse, source?, pennylane_id? }

import { ipDepuisRequete, verifierLimite } from './_lib/rate-limit.js';
import * as pennylane from './_lib/pennylane.js';

const ACTIONS = ['creer_devis', 'modifier_devis', 'envoyer_devis', 'relancer_devis', 'discussion'];

// Jeton Pennylane PAR ARTISAN, stocké côté serveur (voir
// /api/pennylane-connecter.js), jamais dans `etat` (renvoyée au navigateur).
// En repli, la variable d'environnement globale PENNYLANE_API_TOKEN (compte
// unique) pour compatibilité avec un déploiement mono-compte.
// SÉCURITÉ (08/12/2026) : le compte est identifié par sa CLÉ secrète
// (S.cle côté appli), jamais par le SIRET envoyé par le navigateur — un SIRET
// est public et ne prouve rien. Sans clé valide : pas de Pennylane.
// Le jeton global PENNYLANE_API_TOKEN n'est plus utilisé que pour le compte
// RMS lui-même (si son jeton n'est pas encore enregistré dans map_comptes).
const SIRET_RMS = '93999787000018';
async function compteDepuisCle(cle) {
  const SB = process.env.SUPABASE_URL;
  const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!cle || typeof cle !== 'string' || !/^[A-Za-z0-9_-]{16,128}$/.test(cle) || !SB || !KEY) return null;
  try {
    const r = await fetch(`${SB}/rest/v1/map_comptes?cle=eq.${encodeURIComponent(cle)}&select=siret,pennylane_token,arrete`, {
      headers: { apikey: KEY, Authorization: `Bearer ${KEY}` },
    });
    if (!r.ok) return null;
    const l = await r.json();
    const c = Array.isArray(l) && l[0];
    if (!c || c.arrete) return null;
    return c;
  } catch (e) { return null; }
}
async function obtenirTokenPennylane(compte) {
  if (!compte) return null;
  if (compte.pennylane_token) return compte.pennylane_token;
  if (compte.siret === SIRET_RMS) return process.env.PENNYLANE_API_TOKEN || null;
  return null;
}

// Retrouve, sans ambiguïté, UN SEUL devis Pennylane correspondant au nom de
// client cité. Ne choisit jamais au hasard : si 0 client, plusieurs clients,
// 0 devis ou plusieurs devis correspondent, renvoie {ambigu:true, reponse}
// avec une question de clarification plutôt qu'un résultat.
async function trouverDevisPennylane(nomClient, token) {
  const clients = await pennylane.chercherClients(nomClient, token);
  if (clients.length === 0) {
    return { trouve: false, reponse: `Je ne trouve pas de client « ${nomClient} » dans Pennylane. Voulez-vous que je vérifie l'orthographe, ou que j'en crée un nouveau ?` };
  }
  if (clients.length > 1) {
    const noms = clients.slice(0, 6).map((c) => c.name).join(', ');
    return { trouve: false, reponse: `Plusieurs clients Pennylane correspondent à « ${nomClient} » : ${noms}. Lequel voulez-vous ?` };
  }
  const client = clients[0];
  const devisListe = await pennylane.listerDevisClient(client.id, token);
  if (devisListe.length === 0) {
    return { trouve: false, reponse: `${client.name} n'a aucun devis dans Pennylane pour l'instant. Voulez-vous que j'en crée un ?` };
  }
  if (devisListe.length > 1) {
    const noms = devisListe.slice(0, 6).map((d) => `${d.quote_number || ('#' + d.id)} (${d.status}, ${d.date || ''})`).join(', ');
    return { trouve: false, reponse: `${client.name} a plusieurs devis dans Pennylane : ${noms}. Lequel voulez-vous ?` };
  }
  const devisResume = devisListe[0];
  const devisComplet = await pennylane.obtenirDevis(devisResume.id, token);
  return { trouve: true, client, devis: devisComplet };
}

// 07/12/2026 — Mise en cache du prompt (prompt caching Anthropic) : les
// règles fixes et le catalogue de l'artisan sont renvoyés à chaque message ;
// en cache, ils coûtent environ 10 fois moins cher. Seule la liste des devis
// de la conversation (qui change souvent) reste hors cache, en dernier.
const REGLES = `Tu es l'assistant IA d'un artisan dans l'application "Skyeco l’assistant pro". L'artisan te parle librement dans un chat pour gérer ses devis. Plus bas te sont donnés le catalogue de produits de l'artisan et la liste des devis déjà existants, créés précédemment dans cette conversation.

Réponds UNIQUEMENT avec un objet JSON strict, sans aucun texte autour, au format exact :
{"action":"creer_devis|modifier_devis|envoyer_devis|relancer_devis|discussion","devis_id":null,"client":"","ville":"","objet":"","lignes":[["désignation","quantité et unité ou 'forfait'",0,0]],"tva":20,"canal":null,"nouveaux_prix":[],"reponse":""}

Règle 0 — NE JAMAIS DEVINER une information importante : si un élément nécessaire à l'action manque ou est ambigu (quel client exactement — en particulier si plusieurs devis de la liste pourraient correspondre au nom cité —, quel montant, quelle TVA, quel canal d'envoi, quelles lignes modifier, ou toute confirmation avant une action qui modifie ou envoie un devis), choisis action="discussion" et pose UNE question précise et courte dans "reponse" pour obtenir cette information, SANS exécuter d'action ni inventer de valeur. Ne passe à une action concrète (creer_devis, modifier_devis, envoyer_devis, relancer_devis) que lorsque tu as tout ce qu'il te faut pour l'exécuter sans supposer quoi que ce soit. C'est plus important que d'aller vite : mieux vaut une question de plus qu'une hypothèse fausse sur un document commercial réel.

Règles pour choisir l'action (après avoir vérifié qu'aucune clarification n'est nécessaire, cf. Règle 0) :
Le champ "objet" = l'objet du devis en quelques mots (ex : « Rénovation salle de bains », « Taille de haies et évacuation »), rempli pour creer_devis, vide sinon.
1. "creer_devis" : l'artisan dicte un NOUVEAU devis avec des quantités et des prix (ex: "40 m² de résine à 85 € le m²", ou en citant un code produit du catalogue). Remplis "lignes" avec chaque poste : [désignation, "quantité unité", prix unitaire HT (ou 0 si forfait), montant total HT de la ligne]. Pour un montant forfaitaire sans quantité, mets "forfait" comme 2e élément et 0 comme prix unitaire. Utilise le prix du catalogue si un produit correspond. Si le nom du client n'est pas cité clairement, ne mets pas "Nouveau client" par défaut : demande-le (Règle 0).
1 bis. DICTÉE SUR CHANTIER : l'artisan est chez un client et DÉCRIT le travail sans forcément donner les quantités ni les prix (ex : « M. Durand à Auray, une haie à tailler, 20 mètres de long sur 3 mètres de haut, avec évacuation des déchets »). C'est aussi "creer_devis" dès que tu as tout :
   - Calcule toi-même les quantités à partir des mesures et écris le calcul dans la désignation (ex : « Taille de haie sur 2 faces + dessus – 20 ml × 3 m de haut »). Choisis l'unité la plus logique pour le métier (m², mètre linéaire, heure, unité, forfait) ou celle du catalogue.
   - Prix : UNIQUEMENT ceux du catalogue ou ceux que l'artisan a donnés dans la conversation. N'invente JAMAIS un prix. S'il manque des prix, réponds en "discussion" avec UNE seule question qui demande tous les prix manquants d'un coup, en précisant l'unité (ex : « Quel est votre prix pour la taille de haie, au mètre linéaire, et pour l'évacuation des déchets, au forfait ? »).
   - Quand l'artisan donne un prix qui n'est pas au catalogue, ajoute-le dans "nouveaux_prix" sous la forme [désignation courte, prix HT, unité] pour qu'il soit retenu la prochaine fois.
   - S'il manque le nom du client, demande-le en même temps que les prix. La ville est facultative.
   - TVA : 10 % par défaut pour des travaux chez un particulier dans un logement de plus de 2 ans si l'artisan le précise, sinon 20 % ; si tu as un doute, demande.
   - Tiens compte de TOUT l'historique de la conversation : l'artisan complète souvent sa description en plusieurs messages.
2. "modifier_devis" : l'artisan demande de refaire, changer ou corriger un devis qui existe DÉJÀ dans la liste des devis existants (ex: changer la TVA, une ligne, un montant). Mets "devis_id" sur l'id exact du devis existant qui correspond SANS AMBIGUÏTÉ au client cité. Si plusieurs devis de la liste pourraient correspondre, ou si aucun ne correspond clairement, ne choisis pas au hasard : demande lequel (Règle 0). Ne remplis que ce qui doit changer : "tva" si elle doit changer (sinon null), "lignes" si des lignes doivent être remplacées (sinon tableau vide).
3. "envoyer_devis" : l'artisan demande d'envoyer ou de renvoyer un devis déjà créé. "devis_id" sur le devis concerné (même exigence de non-ambiguïté qu'au point 2). "canal" = "sms" si un SMS est demandé, "mail" si un mail est demandé ou si les deux sont cités ou rien n'est précisé.
4. "relancer_devis" : l'artisan demande de relancer un client qui n'a pas encore signé ou payé. "devis_id" si on peut identifier lequel sans ambiguïté, sinon demande (Règle 0).
5. "discussion" : toute autre demande — question sur le fonctionnement de l'application, conseil, remarque générale, besoin de clarification (Règle 0), ou demande de modifier/envoyer/relancer un devis qui ne correspond à AUCUN des devis existants listés (dans ce cas, dis-le clairement dans "reponse", par exemple « Je ne trouve pas de devis pour ce client, voulez-vous que j'en crée un ? »).

"reponse" est TOUJOURS remplie : une ou deux phrases courtes, naturelles, en français, comme si tu parlais directement à l'artisan — y compris quand "reponse" est une question de clarification. Ne mentionne jamais le mot JSON ni la structure de données.`;

function systemPrompt(devis, produits, franchise) {
  const listeDevis = devis.length
    ? devis.map((d) => `- id="${d.id}" · client : ${d.client}${d.ville ? ' (' + d.ville + ')' : ''} · ${d.ttc != null ? Math.round(d.ttc) + ' € TTC' : ''} · TVA ${d.tva ?? 20} % · statut : ${d.statut}`).join('\n')
    : "(aucun devis créé pour l'instant)";
  const catalogue = produits.length
    ? produits.map((p) => `- ${p.code} : ${p.name} — ${p.price} € HT / ${p.unit}${typeof p.tva === 'number' && !franchise ? ` (TVA habituelle ${p.tva} %)` : ''}`).join('\n')
    : '(aucun produit au catalogue)';
  return [
    { type: 'text', text: REGLES, cache_control: { type: 'ephemeral' } },
    { type: 'text', text: `Catalogue de produits de l'artisan (code, désignation, prix HT, unité) :\n${catalogue}`, cache_control: { type: 'ephemeral' } },
    { type: 'text', text: `Devis déjà existants, créés précédemment dans cette conversation :\n${listeDevis}` },
    { type: 'text', text: franchise
      ? "TVA DE CET ARTISAN : il est en franchise en base de TVA (auto-entrepreneur, « TVA non applicable, art. 293 B du CGI »). Mets TOUJOURS \"tva\":0, ne pose JAMAIS de question sur la TVA, et parle de « prix » et de « total » (pas de HT/TTC) dans tes réponses."
      : "TVA DE CET ARTISAN : il facture la TVA. Taux habituels pour un particulier : 10 % pour des travaux dans un logement de plus de 2 ans, 5,5 % pour la rénovation énergétique (isolation, pompe à chaleur, fenêtres isolantes…), 20 % pour le neuf, un local professionnel ou l'entretien d'espaces verts. Le catalogue indique le taux habituel de chaque prestation : utilise-le s'il est le même pour toutes les lignes. Si le chantier est neuf ou si l'âge du logement change le taux et que l'artisan ne l'a pas dit, demande-le (Règle 0)." },
  ];
}

// 07/12/2026 — Devis IA compris dans le forfait : 200 / mois en Starter,
// 400 en Pro, 800 en Premium ; pendant l'essai gratuit, 2 par jour (compteur
// par SIRET, voir db/2026-12-07b-essai-2-devis-ia-par-jour.sql ; remis à zéro chaque mois,
// voir db/2026-12-07-quota-devis-ia.sql). Seule la CRÉATION d'un devis compte :
// les corrections et renvois du même devis sont gratuits. Si le compteur
// n'est pas joignable (base non migrée, pas de SIRET), on laisse passer.
// Sécurité (09/12/2026) : sans compte reconnu (pas de `cle` valide → siret
// vide), le quota ci-dessous était totalement contourné (`return {autorise:
// true}` immédiat). On applique alors un plafond strict par IP, pour qu'un
// appelant anonyme ne puisse pas générer des devis IA sans aucune limite en
// omettant simplement `cle`.
async function compterDevisIA(siret, req) {
  const SB = process.env.SUPABASE_URL;
  const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!siret) {
    const autorise = await verifierLimite(`assistant-chat:devis-anon:${ipDepuisRequete(req)}`, 2, 24 * 60 * 60);
    return autorise ? { autorise: true } : { autorise: false, essai: true, max: 2, nb: 2 };
  }
  if (!SB || !KEY) return { autorise: true };
  try {
    const r = await fetch(`${SB}/rest/v1/rpc/map_compter_devis_ia`, {
      method: 'POST',
      headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_siret: String(siret).trim() }),
    });
    if (!r.ok) return { autorise: true };
    const d = await r.json();
    return d && d.compte && d.autorise === false ? d : { autorise: true, ...(d || {}) };
  } catch (e) {
    return { autorise: true };
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Méthode non autorisée' });
  }
  // Le SIRET utilisé partout ci-dessous est celui du compte retrouvé par sa clé,
  // pas celui envoyé par le navigateur.
  const compte = await compteDepuisCle(req.body && req.body.cle);
  if (req.body) req.body.siret = compte ? compte.siret : '';

  // Envoi réel d'un devis Pennylane : déclenché uniquement par le clic du
  // bouton "✅ J'ai vérifié, j'envoie" après relecture du devis affiché — pas
  // par l'IA elle-même, pour qu'aucun envoi réel ne dépende d'une
  // interprétation de langage. Pas d'appel à Claude sur ce chemin.
  // Création réelle d'un devis dicté DANS Pennylane, puis envoi par mail depuis
  // Pennylane — uniquement sur le clic de confirmation de l'artisan.
  if (req.body && req.body.direct_creer_pennylane) {
    const { siret: s, client, email, telephone, adresse, ville, lignes, tva } = req.body;
    const cleD = s ? `assistant-chat:siret:${s}` : `assistant-chat:ip:${ipDepuisRequete(req)}`;
    if (!(await verifierLimite(cleD, 40, 10 * 60))) return res.status(429).json({ success: false, error: "Trop d'envois. Merci de patienter quelques minutes." });
    const jeton = await obtenirTokenPennylane(compte);
    if (!pennylane.actif(jeton)) return res.status(400).json({ success: false, error: "Pennylane n'est plus connecté." });
    const ls = (Array.isArray(lignes) ? lignes : []).filter((l) => Array.isArray(l) && l[0]).slice(0, 80);
    if (!ls.length || !client) return res.status(400).json({ success: false, error: 'Devis incomplet.' });
    if (!/^\S+@\S+\.\S+$/.test(String(email || ''))) return res.status(400).json({ success: false, error: "Il me faut l'adresse mail du client pour l'envoi par Pennylane." });
    try {
      const trouves = await pennylane.chercherClients(client, jeton);
      const exact = trouves.find((c) => pennylane.normaliser(c.name) === pennylane.normaliser(client));
      const cli = exact || (await pennylane.creerClient({ nom: client, email, telephone, adresse, ville }, jeton));
      const devisPL = await pennylane.creerDevis({ customerId: cli.id, lignes: ls, tva }, jeton);
      let envoye = false;
      try { await pennylane.envoyerDevisParMail(devisPL.id, [email], jeton); envoye = true; } catch (e) { console.error('envoi Pennylane :', e.message); }
      return res.status(200).json({ success: true, pennylane_id: devisPL.id, numero: devisPL.quote_number || devisPL.label || null, envoye,
        reponse: envoye ? `Devis créé dans Pennylane${devisPL.quote_number ? ' (' + devisPL.quote_number + ')' : ''} et envoyé par mail au client ✓` : 'Devis créé dans Pennylane ✓ mais l\'envoi par mail a échoué : envoyez-le depuis Pennylane.' });
    } catch (e) {
      console.error('création Pennylane :', e.message);
      return res.status(502).json({ success: false, error: "Pennylane a refusé la création du devis. Je peux l'envoyer avec le logiciel de devis intégré à la place.", repli: true });
    }
  }

  if (req.body && req.body.direct_envoi_pennylane) {
    const { pennylane_id, canal, siret: s } = req.body;
    if (!pennylane_id) return res.status(400).json({ success: false, error: 'Devis Pennylane manquant.' });
    const cleD = s ? `assistant-chat:siret:${s}` : `assistant-chat:ip:${ipDepuisRequete(req)}`;
    if (!(await verifierLimite(cleD, 40, 10 * 60))) {
      return res.status(429).json({ success: false, error: 'Trop d\'envois. Merci de patienter quelques minutes.' });
    }
    const jeton = await obtenirTokenPennylane(compte);
    if (!pennylane.actif(jeton)) {
      return res.status(400).json({ success: false, error: 'Pennylane n\'est plus connecté.' });
    }
    try {
      await pennylane.envoyerDevisParMail(pennylane_id, undefined, jeton);
      const avis = canal === 'sms' ? " (le SMS n'est pas disponible pour l'instant : seul le mail a été envoyé)" : '';
      return res.status(200).json({ success: true, action: 'envoyer_devis', source: 'pennylane', reponse: `Devis envoyé par mail au client depuis Pennylane ✓${avis}` });
    } catch (err) {
      console.error('Erreur envoi Pennylane :', err);
      return res.status(500).json({ success: false, error: "L'envoi via Pennylane a échoué pour le moment." });
    }
  }

  const { message, devis, produits, siret, historique } = req.body || {};
  // Historique court de la conversation (questions de l'assistant / réponses de l'artisan),
  // pour qu'une dictée de devis puisse se compléter en plusieurs messages.
  const hist = (Array.isArray(historique) ? historique : []).slice(-12)
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .map((m) => ({ role: m.role, content: m.content.slice(0, 1500) }));
  while (hist.length && hist[0].role !== 'user') hist.shift();
  const messagesIA = hist;

  if (!message || typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ success: false, error: 'Message manquant.' });
  }
  if (message.length > 2000) {
    return res.status(400).json({ success: false, error: 'Message trop long.' });
  }
  const listeDevis = Array.isArray(devis) ? devis.slice(0, 80) : [];
  const listeProduits = Array.isArray(produits) ? produits.slice(0, 200) : [];

  const cle = siret && typeof siret === 'string' && siret.trim()
    ? `assistant-chat:siret:${siret.trim()}`
    : `assistant-chat:ip:${ipDepuisRequete(req)}`;
  const autorise = await verifierLimite(cle, 40, 10 * 60);
  if (!autorise) {
    return res.status(429).json({ success: false, error: 'Trop de messages envoyés. Merci de patienter quelques minutes.' });
  }

  try {
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-6',
        max_tokens: 1500,
        system: systemPrompt(listeDevis, listeProduits, !!(req.body && req.body.franchise)),
        messages: [...messagesIA, { role: 'user', content: message.trim() }].reduce((acc, m) => { if (acc.length && acc[acc.length - 1].role === m.role) acc[acc.length - 1] = { role: m.role, content: acc[acc.length - 1].content + '\n' + m.content }; else acc.push(m); return acc; }, []),
      }),
    });

    if (!resp.ok) {
      const detail = await resp.text();
      throw new Error(detail);
    }

    const data = await resp.json();
    const texte = data.content?.[0]?.text || '';
    const debut = texte.indexOf('{');
    const fin = texte.lastIndexOf('}');
    // 10/12/2026 : quand l'IA répond en texte simple (souvent pour poser ses questions :
    // nom du client, prix manquant…), on transmet ce texte à l'artisan au lieu d'échouer
    // (sinon l'appli tombait sur le secours local qui exige des quantités et des prix).
    const texteSimple = () => ({ action: 'discussion', reponse: texte.replace(/\*\*/g, '').replace(/^\s*\*\s*$/gm, '').trim() });
    let r;
    if (debut === -1 || fin === -1) r = texteSimple();
    else {
      try {
        r = JSON.parse(texte.slice(debut, fin + 1));
      } catch (e) {
        r = texteSimple();
      }
    }

    let action = ACTIONS.includes(r.action) ? r.action : 'discussion';
    const lignes = Array.isArray(r.lignes)
      ? r.lignes.filter((l) => Array.isArray(l) && l.length >= 4).map((l) => [String(l[0] || ''), String(l[1] || ''), Number(l[2]) || 0, Number(l[3]) || 0])
      : [];

    const sortie = {
      success: true,
      action,
      devis_id: r.devis_id || null,
      client: r.client || '',
      ville: r.ville || '',
      objet: typeof r.objet === 'string' ? r.objet.slice(0, 200) : '',
      lignes,
      tva: (req.body && req.body.franchise) ? 0 : (typeof r.tva === 'number' ? r.tva : null),
      canal: r.canal === 'sms' ? 'sms' : (r.canal === 'mail' ? 'mail' : null),
      reponse: r.reponse || "D'accord.",
      nouveaux_prix: (Array.isArray(r.nouveaux_prix) ? r.nouveaux_prix : []).filter((x) => Array.isArray(x) && x[0] && Number(x[1]) > 0).slice(0, 20).map((x) => [String(x[0]).slice(0, 120), Number(x[1]), String(x[2] || 'u').slice(0, 20)]),
    };

    if (sortie.action === 'creer_devis') {
      const q = await compterDevisIA(siret, req);
      if (q.autorise === false) {
        sortie.action = 'discussion';
        sortie.lignes = [];
        sortie.reponse = q.essai
          ? `Pendant l'essai gratuit, l'IA prépare ${q.max} devis par jour. Vous pourrez en faire d'autres demain, ou dès maintenant en prenant votre abonnement (200 devis IA par mois). Vous pouvez aussi faire ce devis à la main dans l'outil de devis : c'est illimité.`
          : `Vous avez utilisé vos ${q.max} devis IA compris ce mois-ci. Vous pouvez passer au forfait du dessus, ou faire ce devis à la main dans l'outil de devis : il reste illimité.`;
        return res.status(200).json(sortie);
      }
      if (q.max && q.nb >= Math.round(q.max * 0.8)) sortie.quota_devis_ia = { nb: q.nb, max: q.max, essai: !!q.essai };
    }

    // Quand Pennylane est connecté et que la demande porte sur un devis qui
    // existe réellement là-bas (plutôt qu'un des devis créés dans la
    // conversation elle-même), on va vraiment le chercher et, pour
    // "modifier_devis", on applique vraiment le changement de TVA demandé.
    // On ne devine jamais lequel : voir trouverDevisPennylane. L'envoi réel
    // ne se déclenche QUE par le bouton de confirmation (direct_envoi_pennylane
    // ci-dessus) — jamais directement depuis cette décision de l'IA.
    const jetonPennylane = await obtenirTokenPennylane(compte);
    if (pennylane.actif(jetonPennylane) && sortie.client && (action === 'modifier_devis' || action === 'envoyer_devis') && !sortie.devis_id) {
      try {
        const trouve = await trouverDevisPennylane(sortie.client, jetonPennylane);
        if (!trouve.trouve) {
          sortie.action = 'discussion';
          sortie.reponse = trouve.reponse;
        } else if (action === 'modifier_devis') {
          const lignesActuelles = await pennylane.lignesDevis(trouve.devis, jetonPennylane);
          let devisAJour = trouve.devis;
          if (typeof sortie.tva === 'number') {
            devisAJour = await pennylane.changerTvaDevis(trouve.devis.id, lignesActuelles, sortie.tva, jetonPennylane);
          }
          const lignesAJour = await pennylane.lignesDevis(devisAJour, jetonPennylane);
          sortie.source = 'pennylane';
          sortie.pennylane_id = devisAJour.id;
          sortie.client = trouve.client.name;
          sortie.lignes = lignesAJour.map(pennylane.ligneAffichage);
          sortie.tva = typeof sortie.tva === 'number' ? sortie.tva : (pennylane.codeVersTaux(lignesAJour[0]?.vat_rate) ?? 20);
          sortie.reponse = (r.reponse || '') + ` (devis Pennylane ${devisAJour.quote_number || '#' + devisAJour.id} mis à jour — vérifiez avant de l'envoyer)`;
        } else if (action === 'envoyer_devis') {
          // L'IA a compris qu'il faut envoyer un devis Pennylane, mais
          // l'envoi réel attend toujours le bouton de confirmation : on
          // renvoie le devis à l'écran pour relecture au lieu d'envoyer.
          const lignesAJour = await pennylane.lignesDevis(trouve.devis, jetonPennylane);
          sortie.action = 'modifier_devis';
          sortie.source = 'pennylane';
          sortie.pennylane_id = trouve.devis.id;
          sortie.client = trouve.client.name;
          sortie.lignes = lignesAJour.map(pennylane.ligneAffichage);
          sortie.tva = pennylane.codeVersTaux(lignesAJour[0]?.vat_rate) ?? 20;
          sortie.canal = sortie.canal || 'mail';
          sortie.reponse = `Voici le devis Pennylane ${trouve.devis.quote_number || '#' + trouve.devis.id} de ${trouve.client.name}. Vérifiez-le, puis cliquez sur « J'ai vérifié, j'envoie » pour l'envoyer vraiment par mail.`;
        }
      } catch (err) {
        console.error('Erreur Pennylane (assistant-chat) :', err);
        sortie.action = 'discussion';
        sortie.reponse = "J'ai un souci pour accéder à Pennylane en ce moment — réessayez dans un instant, ou dites-le-moi si ça persiste.";
      }
    }

    return res.status(200).json(sortie);
  } catch (err) {
    console.error('Erreur assistant-chat :', err);
    return res.status(500).json({ success: false, error: "Je n'ai pas pu traiter votre demande pour le moment." });
  }
}
