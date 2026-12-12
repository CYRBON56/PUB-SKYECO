// /api/cron-map-mails.js — chaque matin (vercel.json, 5h40 UTC ≈ 6h40 en hiver)
// Pour chaque artisan Skyeco l’assistant pro dont la boîte mail est branchée (table map_mail) :
//  1) lit les mails reçus depuis le dernier passage (IMAP, lecture seule : rien n'est
//     supprimé, déplacé ni marqué comme lu) ;
//  2) l'IA en fait LA SYNTHÈSE DU JOUR : demandes de devis, urgences, à traiter ;
//     envoyée par mail (détaillée) et par SMS (courte) à l'artisan ;
//  3) FACTURES D'ACHAT (Pro et Premium, ou option Starter) : les PDF des factures
//     fournisseurs sont envoyés à l'adresse Pennylane des achats de l'artisan
//     (…@suppliers.pennylane.com) ; sans Pennylane, ils sont joints au mail de synthèse.
// Test manuel : GET avec Authorization: Bearer CRON_SECRET (&cle=… pour un seul compte).
import { simpleParser } from 'mailparser';
import { client, dechiffrer, sb } from './_lib/map-mail.js';
import { smsCourt } from './_lib/sms-court.js';

export const config = { maxDuration: 300 };
const MODELE = 'claude-haiku-5-5';
const ABONNE = ['active', 'trialing', 'past_due'];
const MAX_MAILS = 60;
const echap = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const toE164 = (t) => { const d = String(t || '').replace(/\D/g, ''); if (d.startsWith('33')) return '+' + d; if (d.startsWith('0') && d.length === 10) return '+33' + d.slice(1); return null; };

async function mail({ to, sujet, html, pj = [], fromNom = 'Skyeco' }) {
  if (!process.env.RESEND_API_KEY || !to) return false;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: `${fromNom} <notifications@ecoskybyrms.fr>`, to: [to], subject: sujet, html, attachments: pj.length ? pj : undefined }),
  }).catch(() => null);
  return !!(r && r.ok);
}
async function sms(to, body) {
  const sid = process.env.TWILIO_ACCOUNT_SID, tok = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !tok || !to) return false;
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST', headers: { Authorization: 'Basic ' + Buffer.from(`${sid}:${tok}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: to, From: process.env.TWILIO_FROM_NUMBER || '+15715873896', Body: body }),
  }).catch(() => null);
  return !!(r && r.ok);
}

// ---------- lecture de la boîte ----------
async function lireMails(m, depuis) {
  const c = client({ hote: m.hote, port: m.port, utilisateur: m.utilisateur, mdp: dechiffrer(m.mdp_chiffre) });
  await c.connect();
  const lock = await c.getMailboxLock('INBOX', { readOnly: true });
  const out = [];
  try {
    const uids = (await c.search({ since: new Date(depuis.getTime() - 86400000) }, { uid: true })) || [];
    const derniers = uids.slice(-MAX_MAILS * 2);
    for await (const msg of c.fetch(derniers, { uid: true, envelope: true, internalDate: true, size: true }, { uid: true })) {
      if (new Date(msg.internalDate) <= depuis) continue;
      out.push({ uid: msg.uid, date: msg.internalDate, size: msg.size, de: msg.envelope?.from?.[0] ? `${msg.envelope.from[0].name || ''} <${msg.envelope.from[0].address || ''}>`.trim() : '', objet: msg.envelope?.subject || '(sans objet)', id: msg.envelope?.messageId || String(msg.uid) });
    }
    out.sort((a, b) => new Date(b.date) - new Date(a.date));
    out.splice(MAX_MAILS);
    for (const x of out) {
      if (x.size > 8 * 1024 * 1024) { x.extrait = '(mail trop volumineux, non lu)'; x.pdfs = []; continue; }
      const { content } = await c.download(String(x.uid), undefined, { uid: true });
      const p = await simpleParser(content);
      x.extrait = String(p.text || '').replace(/\s+/g, ' ').trim().slice(0, 600);
      x.pdfs = (p.attachments || []).filter((a) => /pdf/i.test(a.contentType) || /\.pdf$/i.test(a.filename || '')).slice(0, 3).map((a) => ({ nom: a.filename || 'document.pdf', contenu: a.content }));
    }
  } finally { lock.release(); await c.logout().catch(() => {}); }
  return out;
}

// ---------- tri et synthèse par l'IA ----------
async function analyser(mails, artisan) {
  const liste = mails.map((x, i) => `#${i} | De : ${x.de} | Objet : ${x.objet} | PDF joints : ${x.pdfs.map((p) => p.nom).join(', ') || 'aucun'}\n${x.extrait}`).join('\n\n');
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST', headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODELE, max_tokens: 3000, system: `Tu es la secrétaire de ${artisan.entreprise} (${artisan.metier}). Chaque matin tu lis les mails reçus et tu fais la synthèse pour le patron, en français simple et court.
Classe CHAQUE mail dans une catégorie : "devis" (demande de devis ou nouveau projet d'un client), "urgence" (problème urgent, réclamation, chantier bloqué), "client" (échange avec un client existant), "facture_achat" (facture ou avoir d'un FOURNISSEUR, d'un sous-traitant, d'un abonnement payé par l'entreprise — avec un PDF joint), "administratif" (banque, impôts, URSSAF, assurance, administration), "fournisseur" (autre message de fournisseur : devis fournisseur, livraison, promo ciblée), "pub" (publicité, newsletter, prospection reçue), "autre".
Pour chacun : un résumé d'une ligne utile pour agir (qui, quoi, quand, montant si connu) et l'action conseillée en quelques mots (ou "").
RÉPONDS UNIQUEMENT en JSON : {"sms": "synthèse en 1 phrase de 200 caractères max, commence par le nombre de demandes de devis et d'urgences", "mails": [{"i": 0, "cat": "devis", "resume": "", "action": ""}]}`, messages: [{ role: 'user', content: liste || '(aucun mail)' }] }),
  });
  if (!r.ok) throw new Error('Claude ' + r.status);
  const t = ((await r.json()).content || []).map((c) => c.text || '').join('');
  return JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1));
}

const RUBRIQUES = [['urgence', '🚨 Urgences'], ['devis', '📝 Demandes de devis'], ['client', '👷 Clients'], ['facture_achat', "🧾 Factures d'achat"], ['administratif', '🏛️ Administratif'], ['fournisseur', '📦 Fournisseurs'], ['autre', '📨 Autres']];

async function traiterCompte(m, compte) {
  const etat = compte.etat || {}, co = etat.co || {};
  const artisan = { entreprise: co.name || compte.nom || 'votre entreprise', metier: etat.bot?.job || 'artisan', prenom: co.first || '', email: co.mail || compte.email, tel: toE164(co.tel) };
  const forfait = String(compte.forfait || '').toLowerCase();
  const tier = Number(etat.tier) || 1;
  // Pendant l'essai gratuit, seul le Starter tourne : les factures d'achat (Pro, ou option payante)
  // ne s'activent qu'une fois abonné.
  const abonne = ABONNE.includes(compte.abonnement_statut);
  const achatsActifs = !!compte.test_freelance_id || !!compte.offert || (abonne && (forfait === 'pro' || forfait === 'premium' || (!compte.forfait && tier >= 2) || !!etat.options?.factures_achat));
  const depuis = m.dernier_releve ? new Date(m.dernier_releve) : new Date(Date.now() - 86400000);
  const debut = new Date();

  const mails = await lireMails(m, depuis);
  let bilan = { lus: mails.length, factures: 0 };
  if (!mails.length) { await sb(`map_mail?compte_cle=eq.${encodeURIComponent(m.compte_cle)}`, { method: 'PATCH', prefer: 'return=minimal', body: JSON.stringify({ dernier_releve: debut.toISOString(), derniere_erreur: null }) }); return bilan; }

  const ia = await analyser(mails, artisan);
  const parI = Object.fromEntries((ia.mails || []).map((x) => [x.i, x]));
  mails.forEach((x, i) => { x.cat = parI[i]?.cat || 'autre'; x.resume = parI[i]?.resume || x.objet; x.action = parI[i]?.action || ''; });

  // Factures d'achat
  const joindre = [];
  const facturesTraitees = [];
  if (achatsActifs) {
    for (const x of mails.filter((y) => y.cat === 'facture_achat' && y.pdfs.length)) {
      for (const p of x.pdfs) {
        const deja = await sb(`map_mail_factures?compte_cle=eq.${encodeURIComponent(m.compte_cle)}&message_id=eq.${encodeURIComponent(x.id)}&fichier=eq.${encodeURIComponent(p.nom)}&select=fichier`);
        if (deja.length) continue;
        const pj = { filename: p.nom, content: p.contenu.toString('base64') };
        let envoyeA = null;
        if (m.pennylane_achats) {
          const ok = await mail({ to: m.pennylane_achats, fromNom: artisan.entreprise, sujet: `Facture fournisseur – ${x.objet}`.slice(0, 180), html: `<p>Facture transmise automatiquement par Skyeco l’assistant pro.</p><p>De : ${echap(x.de)}<br>Objet : ${echap(x.objet)}</p>`, pj: [pj] });
          if (ok) envoyeA = m.pennylane_achats;
        }
        if (!envoyeA && joindre.length < 8) { joindre.push(pj); envoyeA = 'synthese'; }
        if (envoyeA) {
          await sb('map_mail_factures', { method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal', body: JSON.stringify({ compte_cle: m.compte_cle, message_id: x.id, fichier: p.nom, envoye_a: envoyeA }) });
          facturesTraitees.push(`${p.nom}${envoyeA === m.pennylane_achats ? ' → Pennylane ✓' : ' (jointe à ce mail)'}`);
        }
      }
    }
  }
  bilan.factures = facturesTraitees.length;

  // Mail de synthèse
  const blocs = RUBRIQUES.map(([cat, titre]) => {
    const l = mails.filter((x) => x.cat === cat);
    if (!l.length) return '';
    return `<h3 style="margin:18px 0 6px;font-size:16px;color:#14213D">${titre} (${l.length})</h3><ul style="padding-left:18px;margin:0">${l.map((x) => `<li style="margin-bottom:6px"><b>${echap(x.resume)}</b>${x.action ? `<br><span style="color:#B45309">→ ${echap(x.action)}</span>` : ''}<br><span style="color:#6B7280;font-size:12px">${echap(x.de)} · ${echap(x.objet)}</span></li>`).join('')}</ul>`;
  }).join('');
  const nbPub = mails.filter((x) => x.cat === 'pub').length;
  const achats = facturesTraitees.length ? `<h3 style="margin:18px 0 6px;font-size:16px;color:#14213D">🧾 Factures d'achat traitées</h3><ul style="padding-left:18px;margin:0">${facturesTraitees.map((f) => `<li>${echap(f)}</li>`).join('')}</ul>` : '';
  const html = `<div style="font-family:Arial,sans-serif;max-width:620px;color:#1A1F2E"><h2 style="color:#14213D;margin:0 0 4px">Bonjour ${echap(artisan.prenom)} ☀️</h2><p style="color:#5B6476;margin:0 0 10px">Synthèse de vos ${mails.length} mail${mails.length > 1 ? 's' : ''} reçus depuis hier.</p><p style="background:#F6F7FB;border-radius:10px;padding:10px 12px"><b>${echap(ia.sms || '')}</b></p>${blocs}${achats}${nbPub ? `<p style="color:#6B7280;margin-top:16px">+ ${nbPub} publicité${nbPub > 1 ? 's' : ''} ou newsletter${nbPub > 1 ? 's' : ''} sans importance.</p>` : ''}<p style="color:#9CA3AF;font-size:12px;margin-top:20px">Skyeco l’assistant pro lit votre boîte en lecture seule : rien n'a été supprimé, déplacé ni marqué comme lu.</p></div>`;
  await mail({ to: artisan.email, sujet: `☀️ Vos mails du jour : ${ia.sms ? String(ia.sms).slice(0, 90) : mails.length + ' messages'}`, html, pj: joindre });
  // SMS seulement s'il y a une demande de devis ou une urgence (le reste est dans le mail, gratuit)
  const important = mails.some((x) => x.cat === 'devis' || x.cat === 'urgence');
  if (artisan.tel && ia.sms && important) await sms(artisan.tel, smsCourt('Skyeco: ' + ia.sms + ' Detail dans vos mails.', 1));

  await sb(`map_mail?compte_cle=eq.${encodeURIComponent(m.compte_cle)}`, { method: 'PATCH', prefer: 'return=minimal', body: JSON.stringify({ dernier_releve: debut.toISOString(), derniere_erreur: null }) });
  return bilan;
}

export default async function handler(req, res) {
  if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).json({ erreur: 'Non autorisé' });
  const filtre = req.query?.cle ? `&compte_cle=eq.${encodeURIComponent(req.query.cle)}` : '';
  const boites = await sb(`map_mail?actif=eq.true${filtre}&select=*`);
  const resultats = [];
  for (let i = 0; i < boites.length; i += 4) {
    await Promise.all(boites.slice(i, i + 4).map(async (m) => {
      try {
        const compte = (await sb(`map_comptes?cle=eq.${encodeURIComponent(m.compte_cle)}&select=cle,nom,email,cree_le,essai_fin,offert,test_freelance_id,forfait,abonnement_statut,etat`))[0];
        if (!compte) return;
        const enEssai = Date.now() < (compte.essai_fin ? new Date(compte.essai_fin).getTime() : new Date(compte.cree_le).getTime() + 7 * 86400000);
        if (!compte.offert && !ABONNE.includes(compte.abonnement_statut) && !enEssai) { resultats.push({ cle: m.compte_cle, ignore: 'pas abonné' }); return; }
        resultats.push({ cle: m.compte_cle, ...(await traiterCompte(m, compte)) });
      } catch (e) {
        const msg = String(e.responseText || e.message || e).slice(0, 300);
        console.error('cron-map-mails', m.compte_cle, msg);
        const nouvelle = m.derniere_erreur == null;
        await sb(`map_mail?compte_cle=eq.${encodeURIComponent(m.compte_cle)}`, { method: 'PATCH', prefer: 'return=minimal', body: JSON.stringify({ derniere_erreur: msg }) }).catch(() => {});
        if (nouvelle && /auth|login|credential|password|invalid/i.test(msg)) {
          const c = (await sb(`map_comptes?cle=eq.${encodeURIComponent(m.compte_cle)}&select=etat`).catch(() => []))[0];
          await sms(toE164(c?.etat?.co?.tel), "Skyeco l'assistant pro : je n'arrive plus à lire vos mails (code d'application refusé). Reconnectez votre messagerie dans l'appli : skyeco.fr/mon-assistant-pro/inscription/");
        }
        resultats.push({ cle: m.compte_cle, erreur: msg });
      }
    }));
  }
  return res.status(200).json({ ok: true, boites: boites.length, resultats });
}
