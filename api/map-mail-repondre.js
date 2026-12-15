// /api/map-mail-repondre.js (15/12/2026) — « Réponds à ce mail » dans Skyeco l'assistant pro
// L'artisan écrit dans l'onglet Assistant : « regarde le mail de M. Dupont et fais une réponse ».
//  POST { action:'preparer', cle, demande }
//     → lit les derniers mails de SA boîte (IMAP, lecture seule), l'IA retrouve le bon
//       et rédige un BROUILLON de réponse. Rien n'est envoyé.
//     ← { ok, mail:{uid,de,email,objet,date,extrait}, brouillon:{a,objet,corps}, question?, quota }
//  POST { action:'envoyer', cle, uid, a, objet, corps }
//     → envoyé UNIQUEMENT sur le clic « ✅ J'envoie » de l'artisan, depuis SA propre adresse
//       (SMTP, même code d'application), en réponse au mail d'origine, et rangé dans
//       ses « Messages envoyés ».
// Compris dans tous les forfaits : 200 réponses IA / mois en Starter, 400 en Pro, 800 en Premium
// (compteur map_compter_reponses_mail, voir db/2026-12-15-reponses-mail-ia.sql).
// Pas pendant l'essai gratuit (la messagerie n'y est pas branchable).
import nodemailer from 'nodemailer';
import { simpleParser } from 'mailparser';
import { verifierLimite, ipDepuisRequete } from './_lib/rate-limit.js';
import { client, dechiffrer, sb } from './_lib/map-mail.js';

export const config = { maxDuration: 60 };
const MODELE = 'claude-haiku-5-5';
const ABONNE = ['active', 'trialing', 'past_due'];
const NB_MAILS = 25;

// Serveur d'envoi correspondant au serveur de lecture
function smtpDe(hote) {
  const connus = {
    'imap.gmail.com': ['smtp.gmail.com', 465], 'imap.ionos.fr': ['smtp.ionos.fr', 465],
    'imap.orange.fr': ['smtp.orange.fr', 465], 'imap.free.fr': ['smtp.free.fr', 465],
    'imap.sfr.fr': ['smtp.sfr.fr', 465], 'imap.mail.yahoo.com': ['smtp.mail.yahoo.com', 465],
    'imap.mail.me.com': ['smtp.mail.me.com', 587],
  };
  const [h, port] = connus[hote] || [String(hote).replace(/^imap\./, 'smtp.'), 465];
  return { host: h, port, secure: port === 465 };
}

async function compteEtBoite(cle) {
  const compte = (await sb(`map_comptes?cle=eq.${encodeURIComponent(cle)}&select=cle,siret,nom,email,offert,arrete,forfait,abonnement_statut,etat`))[0];
  if (!compte) return { erreur: 'Compte introuvable.', code: 404 };
  if (compte.arrete) return { erreur: 'Votre assistant est arrêté.', code: 403 };
  if (!compte.offert && !ABONNE.includes(compte.abonnement_statut)) {
    return { erreur: "Répondre à vos mails fait partie de l'abonnement (dès le Starter). Pendant l'essai gratuit, la messagerie ne peut pas être branchée.", code: 403, essai: true };
  }
  const boite = (await sb(`map_mail?compte_cle=eq.${encodeURIComponent(cle)}&actif=eq.true&select=*`))[0];
  if (!boite) return { erreur: "Votre messagerie n'est pas encore branchée. Allez dans « Connexions » › Messagerie pour la brancher avec votre code d'application.", code: 400, pasBranche: true };
  return { compte, boite };
}

const adresse = (a) => (a && a.address) || '';
const nomDe = (a) => (a ? `${a.name || ''} <${a.address || ''}>`.trim() : '');

async function lireDerniers(boite) {
  const c = client({ hote: boite.hote, port: boite.port || 993, utilisateur: boite.utilisateur, mdp: dechiffrer(boite.mdp_chiffre) });
  await c.connect();
  const lock = await c.getMailboxLock('INBOX', { readOnly: true });
  const out = [];
  try {
    const uids = (await c.search({ since: new Date(Date.now() - 21 * 86400000) }, { uid: true })) || [];
    const derniers = uids.slice(-NB_MAILS);
    for await (const msg of c.fetch(derniers, { uid: true, envelope: true, internalDate: true, size: true }, { uid: true })) {
      out.push({ uid: msg.uid, date: msg.internalDate, size: msg.size, de: nomDe(msg.envelope?.from?.[0]), email: adresse(msg.envelope?.replyTo?.[0]) || adresse(msg.envelope?.from?.[0]), objet: msg.envelope?.subject || '(sans objet)' });
    }
    out.sort((a, b) => new Date(b.date) - new Date(a.date));
    for (const x of out) {
      if (x.size > 6 * 1024 * 1024) { x.extrait = '(mail volumineux, pièces jointes)'; continue; }
      const { content } = await c.download(String(x.uid), undefined, { uid: true });
      const p = await simpleParser(content);
      x.extrait = String(p.text || '').replace(/\s+/g, ' ').trim().slice(0, 1200);
    }
  } finally { lock.release(); await c.logout().catch(() => {}); }
  return out;
}

async function compter(siret) {
  try {
    const r = await sb('rpc/map_compter_reponses_mail', { method: 'POST', body: JSON.stringify({ p_siret: String(siret || '') }) });
    return r && r.compte && r.autorise === false ? r : { autorise: true, ...(r || {}) };
  } catch { return { autorise: true }; }
}

async function ia(demande, mails, compte) {
  const co = (compte.etat && compte.etat.co) || {};
  const signataire = [[co.first, co.last].filter(Boolean).join(' '), co.name || compte.nom].filter(Boolean).join('\n');
  const liste = mails.map((x, i) => `#${i} | ${new Date(x.date).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })} | De : ${x.de} | Objet : ${x.objet}\n${x.extrait}`).join('\n\n');
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST', headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: MODELE, max_tokens: 1500,
      system: `Tu es la secrétaire de ${co.name || compte.nom || "l'entreprise"}${compte.etat?.metier ? ' (' + compte.etat.metier + ')' : ''}. Le patron te demande de répondre à un mail reçu.
1) Retrouve dans la liste LE mail dont il parle (expéditeur, sujet, ou « le dernier » si c'est ce qu'il dit). Si aucun ne correspond ou si plusieurs pourraient correspondre, ne devine pas : mets "i": null et pose UNE question courte dans "question" (en citant les expéditeurs possibles).
2) Rédige la réponse en français, au nom du patron, ton professionnel et chaleureux, courte et claire, en suivant ses consignes s'il en donne. N'invente JAMAIS un prix, une date, une disponibilité ou un engagement qu'il n'a pas donné : si la réponse en a besoin, écris [à compléter] à cet endroit.
Termine par « Cordialement, » puis la signature :
${signataire || '(nom du patron)'}
RÉPONDS UNIQUEMENT en JSON : {"i": 0, "question": "", "objet": "Re: …", "corps": "texte de la réponse", "explication": "1 phrase pour le patron : à qui tu réponds et ce que dit la réponse"}`,
      messages: [{ role: 'user', content: `Demande du patron : ${demande}\n\nDerniers mails reçus :\n${liste || '(aucun mail)'}` }],
    }),
  });
  if (!r.ok) throw new Error('Claude ' + r.status);
  const t = ((await r.json()).content || []).map((c) => c.text || '').join('');
  return JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1));
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ erreur: 'Méthode non autorisée' });
  const b = req.body || {};
  const cle = String(b.cle || '');
  if (!/^[A-Za-z0-9_-]{10,}$/.test(cle)) return res.status(400).json({ erreur: 'Compte introuvable.' });
  if (!(await verifierLimite('map-mail-rep:' + ipDepuisRequete(req), 40, 3600))) return res.status(429).json({ erreur: 'Trop de demandes, réessayez dans un moment.' });
  try {
    const cb = await compteEtBoite(cle);
    if (cb.erreur) return res.status(cb.code).json({ erreur: cb.erreur, essai: !!cb.essai, pas_branche: !!cb.pasBranche });
    const { compte, boite } = cb;

    if (b.action === 'preparer') {
      const demande = String(b.demande || '').slice(0, 1500);
      const mails = await lireDerniers(boite);
      if (!mails.length) return res.status(200).json({ ok: true, question: "Je ne vois aucun mail reçu ces 3 dernières semaines dans votre boîte de réception." });
      const q = await compter(compte.siret);
      if (!q.autorise) return res.status(200).json({ ok: true, question: `Vous avez utilisé vos ${q.max} réponses IA comprises ce mois-ci. Passez au forfait du dessus pour en avoir plus.` });
      const r = await ia(demande, mails, compte);
      const m = Number.isInteger(r.i) ? mails[r.i] : null;
      if (!m) return res.status(200).json({ ok: true, question: r.question || 'De quel mail parlez-vous ? Donnez-moi le nom de l’expéditeur ou le sujet.' });
      return res.status(200).json({
        ok: true, explication: r.explication || '',
        mail: { uid: m.uid, de: m.de, email: m.email, objet: m.objet, date: m.date, extrait: m.extrait.slice(0, 400) },
        brouillon: { a: m.email, objet: r.objet || ('Re: ' + m.objet), corps: String(r.corps || '') },
        quota: q.max ? { nb: q.nb, max: q.max } : null,
      });
    }

    if (b.action === 'envoyer') {
      const a = String(b.a || '').trim(), objet = String(b.objet || '').slice(0, 300), corps = String(b.corps || '').slice(0, 20000);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a)) return res.status(400).json({ erreur: 'Adresse du destinataire invalide.' });
      if (!corps.trim()) return res.status(400).json({ erreur: 'La réponse est vide.' });
      if (/\[à compléter\]/i.test(corps)) return res.status(400).json({ erreur: 'Il reste un « [à compléter] » dans la réponse : complétez-le avant l’envoi.' });
      const mdp = dechiffrer(boite.mdp_chiffre);
      // En-têtes de réponse (fil de discussion) à partir du mail d'origine
      let ref = {};
      const uid = Number(b.uid);
      const c = client({ hote: boite.hote, port: boite.port || 993, utilisateur: boite.utilisateur, mdp });
      await c.connect();
      try {
        if (uid) {
          const lock = await c.getMailboxLock('INBOX', { readOnly: true });
          try {
            const msg = await c.fetchOne(String(uid), { envelope: true, headers: ['references'] }, { uid: true });
            const mid = msg?.envelope?.messageId;
            const refs = msg?.headers ? String(msg.headers).replace(/^references:\s*/i, '').replace(/\s+/g, ' ').trim() : '';
            if (mid) ref = { inReplyTo: mid, references: [refs, mid].filter(Boolean).join(' ') };
          } finally { lock.release(); }
        }
        const co = (compte.etat && compte.etat.co) || {};
        const nom = co.name || compte.nom || '';
        const transport = nodemailer.createTransport({ ...smtpDe(boite.hote), auth: { user: boite.utilisateur, pass: mdp } });
        const message = { from: nom ? `"${nom.replace(/"/g, '')}" <${boite.email}>` : boite.email, to: a, subject: objet, text: corps, ...ref };
        await transport.sendMail(message);
        // Gmail range lui-même l'envoi dans « Messages envoyés » ; ailleurs on l'y dépose.
        if (!/gmail\.com$/.test(boite.hote)) {
          try {
            const brut = await new Promise((ok, ko) => nodemailer.createTransport({ streamTransport: true, buffer: true }).sendMail(message, (e, i) => (e ? ko(e) : ok(i.message))));
            const dossiers = await c.list();
            const envoyes = dossiers.find((d) => d.specialUse === '\\Sent') || dossiers.find((d) => /sent|envoy/i.test(d.path));
            if (envoyes) await c.append(envoyes.path, brut, ['\\Seen']);
          } catch (e) { console.error('copie envoyés :', e.message); }
        }
      } finally { await c.logout().catch(() => {}); }
      return res.status(200).json({ ok: true });
    }
    return res.status(400).json({ erreur: 'Action inconnue.' });
  } catch (e) {
    const m = String(e.responseText || e.response || e.message || '');
    console.error('map-mail-repondre :', m);
    if (/auth|login|credential|password|invalid|535/i.test(m)) return res.status(400).json({ erreur: "Votre messagerie refuse le code d'application. Reconnectez-la dans « Connexions »." });
    return res.status(500).json({ erreur: 'Souci technique avec votre messagerie, réessayez dans un instant.' });
  }
}
