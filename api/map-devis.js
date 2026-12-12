// /api/map-devis.js
// Logiciel de devis INTÉGRÉ à Skyeco l’assistant pro, pour les artisans sans logiciel compatible.
// Les mentions légales et le logo viennent du questionnaire « Mes devis » (etat.factu du compte).
//  POST { action:'envoyer', cle, devis:{ client, email, telephone, adresse, ville, lignes, tva }, canal:'mail'|'sms' }
//       → numérote (D-AAAA-NNN), enregistre dans map_devis, envoie au client le lien de signature
//         (+ le PDF en pièce jointe par mail). Refuse s'il manque une mention obligatoire.
//  GET  ?t=TOKEN          → le devis (JSON) pour la page publique de signature
//  GET  ?t=TOKEN&pdf=1    → le PDF du devis
//  POST { action:'signer', t, nom, accord:true } → signature électronique simple (horodatée + IP),
//         SMS à l'artisan, mail de confirmation au client.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { verifierLimite, ipDepuisRequete } from './_lib/rate-limit.js';
import { smsCourt } from './_lib/sms-court.js';

const SB = process.env.SUPABASE_URL + '/rest/v1/';
const K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const sb = async (p, init = {}) => {
  const r = await fetch(SB + p, { ...init, headers: { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json', Prefer: init.prefer || 'return=representation', ...(init.headers || {}) } });
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${await r.text()}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
};
const SITE = 'https://www.skyeco.fr';
const eur = (n) => (Math.round(Number(n || 0) * 100) / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const dateFr = (d) => new Date(d).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' });
const toE164 = (t) => { const d = String(t || '').replace(/\D/g, ''); if (d.startsWith('33')) return '+' + d; if (d.startsWith('0') && d.length === 10) return '+33' + d.slice(1); return null; };
const propre = (s, n = 300) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);

// ---------- mentions obligatoires ----------
export const OBLIGATOIRES = {
  raison: "le nom de l'entreprise", adresse: "l'adresse de l'entreprise", siret: 'le SIRET',
  assureur: "l'assureur de votre décennale", contrat: 'le numéro de contrat de la décennale', zone: 'la zone géographique couverte par la décennale',
  mediateur_nom: 'le nom de votre médiateur de la consommation', mediateur_site: 'le site de votre médiateur',
};
export function manquants(f = {}) {
  const m = Object.entries(OBLIGATOIRES).filter(([k]) => !propre(f[k])).map(([, v]) => v);
  if (!f.franchise && !propre(f.tva_intra)) m.push('le numéro de TVA intracommunautaire (ou cochez « TVA non applicable »)');
  if (['SARL', 'EURL', 'SAS', 'SASU', 'SA'].includes(f.forme) && !propre(f.capital)) m.push('le capital social');
  return m;
}

function totaux(lignes, tva, franchise) {
  const ht = lignes.reduce((s, l) => s + (Number(l[3]) || 0), 0);
  const t = franchise ? 0 : Number(tva || 0);
  return { ht, tva: ht * t / 100, ttc: ht * (1 + t / 100), taux: t };
}

// ---------- PDF ----------
export async function fabriquerPdf(d) {
  const f = d.emetteur || {};
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 595, H = 842, M = 42;
  let page = pdf.addPage([W, H]); let y = H - M;
  const navy = rgb(0.08, 0.13, 0.24), gris = rgb(0.36, 0.39, 0.46);
  const winAnsi = (s) => String(s ?? '').replace(/[’‘]/g, "'").replace(/[“”«»]/g, '"').replace(/[–—]/g, '-').replace(/[\u00A0\u202F\u2009]/g, ' ').replace(/[^\x20-\x7E -ÿ€]/g, '');
  const largeur = (t, sz, fo = font) => fo.widthOfTextAtSize(winAnsi(t), sz);
  const couper = (t, sz, max, fo = font) => {
    const out = [];
    for (const para of winAnsi(t).split('\n')) {
      let l = '';
      for (const mot of para.split(' ')) { const e = l ? l + ' ' + mot : mot; if (largeur(e, sz, fo) > max && l) { out.push(l); l = mot; } else l = e; }
      out.push(l);
    }
    return out;
  };
  const nouvellePageSi = (h) => { if (y - h < M + 30) { page = pdf.addPage([W, H]); y = H - M; } };
  const ecrire = (t, x, sz = 9, fo = font, c = navy, max = W - M - x) => {
    for (const l of couper(t, sz, max, fo)) { nouvellePageSi(sz + 3); page.drawText(l, { x, y: y - sz, size: sz, font: fo, color: c }); y -= sz + 3; }
  };

  // En-tête : logo + émetteur à gauche, titre à droite
  const haut = y;
  if (f.logo && /^data:image\/(png|jpe?g);base64,/.test(f.logo)) {
    try {
      const bytes = Buffer.from(f.logo.split(',')[1], 'base64');
      const img = f.logo.startsWith('data:image/png') ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
      const s = Math.min(150 / img.width, 60 / img.height);
      page.drawImage(img, { x: M, y: y - img.height * s, width: img.width * s, height: img.height * s });
      y -= img.height * s + 8;
    } catch { /* logo illisible : on continue sans */ }
  }
  ecrire(f.raison, M, 12, bold, navy, 260);
  ecrire([f.forme, f.capital && `au capital de ${f.capital} €`].filter(Boolean).join(' '), M, 8.5, font, gris, 260);
  ecrire(f.adresse, M, 8.5, font, gris, 260);
  ecrire([f.tel && `Tél. ${f.tel}`, f.email].filter(Boolean).join(' · '), M, 8.5, font, gris, 260);
  ecrire(`SIRET ${f.siret}${f.rcs ? ' · ' + f.rcs : ''}`, M, 8.5, font, gris, 260);
  ecrire(f.franchise ? 'TVA non applicable, art. 293 B du CGI' : `TVA intracommunautaire : ${f.tva_intra}`, M, 8.5, font, gris, 260);
  const basGauche = y;

  y = haut;
  page.drawText('DEVIS', { x: W - M - largeur('DEVIS', 22, bold), y: y - 22, size: 22, font: bold, color: navy }); y -= 30;
  const droite = (t, sz = 9, fo = font) => { page.drawText(winAnsi(t), { x: W - M - largeur(t, sz, fo), y: y - sz, size: sz, font: fo, color: navy }); y -= sz + 4; };
  droite(`N° ${d.numero}`, 10, bold);
  droite(`Date : ${dateFr(d.envoye_le || d.cree_le || Date.now())}`);
  droite(`Valable ${f.validite || 30} jours`);
  droite(f.devis_payant ? 'Devis payant' : 'Devis gratuit');
  y -= 10;
  // Bloc client
  const bx = W - M - 230;
  page.drawRectangle({ x: bx, y: y - 70, width: 230, height: 70, borderColor: rgb(0.85, 0.87, 0.92), borderWidth: 1 });
  const yc = y; y -= 8;
  ecrire('Client', bx + 10, 8, bold, gris, 210);
  ecrire(d.client_nom, bx + 10, 10, bold, navy, 210);
  ecrire(d.client_adresse || '', bx + 10, 8.5, font, gris, 210);
  ecrire([d.client_telephone, d.client_email].filter(Boolean).join(' · '), bx + 10, 8.5, font, gris, 210);
  y = Math.min(basGauche, yc - 78) - 14;

  // Objet du devis
  if (f.objet) { nouvellePageSi(20); ecrire('Objet : ' + propre(f.objet, 200), M, 10, bold); y -= 6; }

  // Tableau des lignes — 08/12/2026 : deux présentations au choix de l'artisan
  //  « detaillee » : Désignation | Qté | Prix unitaire | Total HT | Total TTC (TTC seulement si TVA)
  //  « simple »    : Désignation (quantité × prix rappelés en petit) | Prix — idéal pour les auto-entrepreneurs
  const simple = (f.presentation || (f.franchise ? 'simple' : 'detaillee')) === 'simple';
  const tauxL = f.franchise ? 0 : Number(d.tva || 0);
  const titres = simple
    ? [['Désignation', M + 6], ['Prix', W - M - 70]]
    : f.franchise
      ? [['Désignation', M + 6], ['Quantité', M + 290], ['Prix unitaire', M + 360], ['Total', M + 440]]
      : [['Désignation', M + 6], ['Qté', M + 245], ['P.U. HT', M + 300], ['Total HT', M + 370], ['Total TTC', M + 440]];
  const largDes = simple ? W - 2 * M - 100 : (f.franchise ? 278 : 232);
  const enTete = () => {
    nouvellePageSi(22);
    page.drawRectangle({ x: M, y: y - 18, width: W - 2 * M, height: 18, color: navy });
    titres.forEach(([t, x]) => page.drawText(winAnsi(t), { x, y: y - 12.5, size: 8.5, font: bold, color: rgb(1, 1, 1) }));
    y -= 24;
  };
  enTete();
  const txt = (t, x, yy, fo = font, sz = 9, c = navy) => page.drawText(winAnsi(t), { x, y: yy, size: sz, font: fo, color: c });
  for (const l of d.lignes) {
    const des = couper(propre(l[0], 500), 9, largDes);
    const forfait = l[1] === 'forfait';
    const detail = simple ? (forfait ? 'forfait' : `${propre(l[1], 30)} × ${eur(l[2])}`) : '';
    nouvellePageSi(des.length * 12 + (detail ? 12 : 0) + 6);
    const y0 = y;
    des.forEach((t, i) => page.drawText(t, { x: M + 6, y: y0 - 9 - i * 12, size: 9, font, color: navy }));
    if (simple) {
      if (detail) txt(detail, M + 6, y0 - 9 - des.length * 12, font, 7.5, gris);
      txt(eur(l[3]), W - M - 70, y0 - 9);
      y = y0 - des.length * 12 - (detail ? 12 : 0) - 6;
    } else {
      const xs = titres.map((t) => t[1]);
      txt(propre(l[1], 30), xs[1], y0 - 9);
      txt(forfait ? '' : eur(l[2]), xs[2], y0 - 9);
      txt(eur(l[3]), xs[3], y0 - 9);
      if (!f.franchise) txt(eur((Number(l[3]) || 0) * (1 + tauxL / 100)), xs[4], y0 - 9);
      y = y0 - des.length * 12 - 6;
    }
    page.drawLine({ start: { x: M, y: y + 2 }, end: { x: W - M, y: y + 2 }, thickness: 0.5, color: rgb(0.9, 0.91, 0.94) });
  }
  const cols = simple ? [M, M, W - M - 190, W - M - 70] : [M, M + 290, M + 370, M + 440];
  // Totaux
  const T = totaux(d.lignes, d.tva, f.franchise);
  y -= 6; nouvellePageSi(60);
  const tot = (lab, val, fo = font) => { page.drawText(winAnsi(lab), { x: cols[2] - 30, y: y - 10, size: 10, font: fo, color: navy }); page.drawText(winAnsi(val), { x: cols[3], y: y - 10, size: 10, font: fo, color: navy }); y -= 15; };
  // 08/12/2026 : TVA la plus claire possible — auto-entrepreneur en franchise : un seul total, sans HT/TTC.
  if (f.franchise) {
    tot('Total à payer', eur(T.ttc), bold);
    page.drawText(winAnsi('TVA non applicable, art. 293 B du CGI'), { x: cols[2] - 30, y: y - 9, size: 8.5, font, color: gris }); y -= 14;
  } else {
    tot('Total HT', eur(T.ht), bold);
    tot(`TVA ${String(T.taux).replace('.', ',')} %`, eur(T.tva));
    tot('Total TTC', eur(T.ttc), bold);
  }
  y -= 10;

  // Conditions et mentions
  const sec = (titre, texte) => { if (!texte) return; nouvellePageSi(30); ecrire(titre, M, 9, bold); ecrire(texte, M, 8.5, font, gris); y -= 5; };
  sec('Conditions de paiement', [f.acompte && Number(f.acompte) > 0 && `Acompte de ${f.acompte} % à la signature, soit ${eur(T.ttc * Number(f.acompte) / 100)}${f.franchise ? '' : ' TTC'}.`, f.paiement || 'Solde à réception de facture.', "En cas de retard de paiement : pénalités au taux de trois fois le taux d'intérêt légal ; pour les clients professionnels, indemnité forfaitaire de 40 € pour frais de recouvrement (art. L441-10 du Code de commerce)."].filter(Boolean).join(' '));
  if (!f.franchise && (T.taux === 10 || T.taux === 5.5)) sec('TVA à taux réduit', `Taux de ${String(T.taux).replace('.', ',')} % applicable aux travaux dans un logement achevé depuis plus de 2 ans, sous réserve de l'attestation simplifiée remplie et signée par le client (art. 278-0 bis A et 279-0 bis du CGI).`);
  if (f.debut_travaux) sec('Délai d\'exécution', f.debut_travaux);
  sec('Assurance décennale', `${f.assureur}, contrat n° ${f.contrat}. Couverture géographique : ${f.zone}.`);
  sec('Médiation de la consommation', `En cas de litige, le client particulier peut recourir gratuitement au médiateur de la consommation : ${f.mediateur_nom} (${f.mediateur_site}).`);
  sec('Droit de rétractation', "Pour un contrat conclu hors établissement (à domicile) avec un particulier : délai de rétractation de 14 jours à compter de la signature ; aucun paiement ne peut être exigé avant l'expiration d'un délai de 7 jours.");
  if (f.mentions_libres) sec('Autres conditions', f.mentions_libres);

  // Signature
  nouvellePageSi(80); y -= 6;
  page.drawRectangle({ x: W - M - 240, y: y - 70, width: 240, height: 70, borderColor: rgb(0.85, 0.87, 0.92), borderWidth: 1 });
  const ys = y; y -= 8;
  ecrire('Bon pour accord – date et signature du client', W - M - 232, 8.5, bold, navy, 225);
  if (d.signe_le) {
    ecrire(`Signé électroniquement par ${d.signataire} le ${new Date(d.signe_le).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })}`, W - M - 232, 8.5, font, rgb(0.09, 0.4, 0.2), 225);
    ecrire('(mention « Bon pour accord » cochée, adresse IP enregistrée)', W - M - 232, 7.5, font, gris, 225);
  }
  y = ys - 80;

  // Pied de page
  pdf.getPages().forEach((p, i, all) => {
    const pied = winAnsi(`${f.raison} · SIRET ${f.siret} · Devis ${d.numero} · page ${i + 1}/${all.length}`);
    p.drawText(pied, { x: (W - font.widthOfTextAtSize(pied, 7)) / 2, y: 22, size: 7, font, color: gris });
  });
  return Buffer.from(await pdf.save());
}

// ---------- envois ----------
async function mail({ to, sujet, html, replyTo, fromNom, pj }) {
  if (!process.env.RESEND_API_KEY || !to) return false;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: `${propre(fromNom, 60).replace(/[<>"]/g, '')} via Skyeco <contact@ecoskybyrms.fr>`, to: [to], reply_to: replyTo || undefined, subject: sujet, html, attachments: pj ? [pj] : undefined }),
  }).catch(() => null);
  return !!(r && r.ok);
}
async function sms(to, body) {
  const sid = process.env.TWILIO_ACCOUNT_SID, tok = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !tok || !to) return false;
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST', headers: { Authorization: 'Basic ' + Buffer.from(`${sid}:${tok}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: to, From: process.env.TWILIO_FROM_NUMBER || '+15715873896', Body: smsCourt(body, 2) }),
  }).catch(() => null);
  return !!(r && r.ok);
}
const echap = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export default async function handler(req, res) {
  try {
    // ----- lecture publique (page de signature / PDF) -----
    if (req.method === 'GET') {
      const t = String(req.query?.t || '');
      if (!/^[a-f0-9]{36}$/.test(t)) return res.status(400).json({ erreur: 'Lien invalide.' });
      const d = (await sb(`map_devis?token=eq.${t}&select=*`))[0];
      if (!d) return res.status(404).json({ erreur: 'Devis introuvable.' });
      if (req.query.pdf) {
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `inline; filename="Devis-${d.numero}.pdf"`);
        return res.status(200).send(await fabriquerPdf(d));
      }
      const { logo, ...em } = d.emetteur || {};
      return res.status(200).json({ numero: d.numero, date: d.envoye_le, client: d.client_nom, lignes: d.lignes, tva: d.tva, total_ht: d.total_ht, total_tva: d.total_tva, total_ttc: d.total_ttc, emetteur: { raison: em.raison, adresse: em.adresse, tel: em.tel, email: em.email, validite: em.validite || 30, acompte: em.acompte || 0, franchise: !!em.franchise }, signe_le: d.signe_le, signataire: d.signataire });
    }
    if (req.method !== 'POST') return res.status(405).json({ erreur: 'Méthode non autorisée' });
    const b = req.body || {};

    // ----- signature par le client -----
    if (b.action === 'signer') {
      if (!(await verifierLimite('map-sign:' + ipDepuisRequete(req), 10, 3600))) return res.status(429).json({ erreur: 'Trop de tentatives.' });
      const t = String(b.t || ''), nom = propre(b.nom, 120);
      if (!/^[a-f0-9]{36}$/.test(t) || !b.accord || nom.length < 2) return res.status(400).json({ erreur: 'Indiquez votre nom et cochez « Bon pour accord ».' });
      const d = (await sb(`map_devis?token=eq.${t}&select=*`))[0];
      if (!d) return res.status(404).json({ erreur: 'Devis introuvable.' });
      if (d.signe_le) return res.status(200).json({ ok: true, deja: true });
      const maj = (await sb(`map_devis?token=eq.${t}&signe_le=is.null`, { method: 'PATCH', body: JSON.stringify({ signe_le: new Date().toISOString(), signataire: nom, ip_signature: ipDepuisRequete(req), statut: 'signe' }) }))[0];
      if (!maj) return res.status(200).json({ ok: true, deja: true });
      const c = (await sb(`map_comptes?cle=eq.${encodeURIComponent(d.compte_cle)}&select=etat`))[0];
      const telArtisan = toE164(c?.etat?.co?.tel);
      await sms(telArtisan, `Skyeco : ${nom} a signé le devis ${d.numero} (${eur(d.total_ttc)} TTC).`);
      if (d.client_email) {
        const pdf = await fabriquerPdf(maj);
        await mail({ to: d.client_email, fromNom: d.emetteur?.raison, replyTo: d.emetteur?.email, sujet: `Devis ${d.numero} signé`, html: `<p>Bonjour,</p><p>Merci, votre signature du devis <b>${echap(d.numero)}</b> (${eur(d.total_ttc)} TTC) est bien enregistrée. Vous trouverez le devis signé en pièce jointe.</p><p>${echap(d.emetteur?.raison)}</p>`, pj: { filename: `Devis-${d.numero}-signe.pdf`, content: pdf.toString('base64') } });
      }
      return res.status(200).json({ ok: true });
    }

    // ----- envoi par l'artisan -----
    if (b.action === 'envoyer') {
      const cle = String(b.cle || '');
      if (!/^[A-Za-z0-9_-]{10,}$/.test(cle)) return res.status(400).json({ erreur: 'Compte introuvable.' });
      if (!(await verifierLimite('map-devis-ip:' + ipDepuisRequete(req), 20, 600))) return res.status(429).json({ erreur: 'Trop de tentatives, réessayez plus tard.' });
      if (!(await verifierLimite('map-devis:' + cle, 40, 86400))) return res.status(429).json({ erreur: "Limite de devis atteinte pour aujourd'hui." });
      const c = (await sb(`map_comptes?cle=eq.${encodeURIComponent(cle)}&select=cle,nom,etat`))[0];
      if (!c) return res.status(404).json({ erreur: 'Compte introuvable.' });
      const f = { ...(c.etat?.factu || {}) };
      const manque = manquants(f);
      if (manque.length) return res.status(400).json({ erreur: 'Il manque sur vos devis : ' + manque.join(', ') + '. Complétez « Mes devis » dans vos connexions.', manquants: manque });
      const dv = b.devis || {};
      const lignes = (Array.isArray(dv.lignes) ? dv.lignes : []).slice(0, 80).map((l) => [propre(l[0], 500), propre(l[1], 40), Number(l[2]) || 0, Number(l[3]) || 0]).filter((l) => l[0]);
      if (!lignes.length) return res.status(400).json({ erreur: 'Le devis est vide.' });
      const canal = b.canal === 'sms' ? 'sms' : 'mail';
      const email = propre(dv.email, 160).toLowerCase(), tel = toE164(dv.telephone);
      if (canal === 'mail' && !/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ erreur: "Il me faut l'adresse mail du client." });
      if (canal === 'sms' && !/^\+33[67]\d{8}$/.test(tel || '')) return res.status(400).json({ erreur: 'Il me faut le portable du client (06 ou 07).' });
      const T = totaux(lignes, dv.tva ?? 20, f.franchise);
      const an = new Date().getFullYear();
      const prec = await sb(`map_devis?compte_cle=eq.${encodeURIComponent(cle)}&numero=like.D-${an}-*&select=numero&order=numero.desc&limit=1`);
      let n = prec[0] ? Number(prec[0].numero.split('-')[2]) + 1 : Number(f.premier_numero) || 1;
      let d = null;
      for (let i = 0; i < 3 && !d; i++, n++) {
        try {
          d = (await sb('map_devis', { method: 'POST', body: JSON.stringify({ compte_cle: cle, numero: `D-${an}-${String(n).padStart(3, '0')}`, client_nom: propre(dv.client, 160) || 'Client', client_email: email || null, client_telephone: tel, client_adresse: propre([dv.adresse, dv.ville].filter(Boolean).join(', '), 300) || null, lignes, tva: T.taux, total_ht: T.ht, total_tva: T.tva, total_ttc: T.ttc, emetteur: { ...f, objet: propre(dv.objet, 200) || null } }) }))[0];
        } catch (e) { if (!/23505|duplicate/.test(e.message)) throw e; }
      }
      if (!d) return res.status(409).json({ erreur: 'Réessayez dans un instant.' });
      const lien = `${SITE}/mon-assistant-pro/devis.html?t=${d.token}`;
      let ok;
      if (canal === 'sms') {
        ok = await sms(tel, `${propre(f.raison, 40)} : voici votre devis ${d.numero} (${eur(T.ttc)} TTC). Consultez-le et signez-le ici : ${lien}`);
      } else {
        const pdf = await fabriquerPdf(d);
        ok = await mail({ to: email, fromNom: f.raison, replyTo: f.email, sujet: `Votre devis ${d.numero} – ${f.raison}`,
          html: `<div style="font-family:Arial,sans-serif;max-width:560px"><p>Bonjour ${echap(propre(dv.client, 80))},</p><p>Veuillez trouver ci-joint votre devis <b>${echap(d.numero)}</b> d'un montant de <b>${eur(T.ttc)} TTC</b>.</p><p style="margin:24px 0"><a href="${lien}" style="background:#14213D;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:bold">Consulter et signer mon devis</a></p><p>Je reste à votre disposition pour toute question.</p><p>${echap(f.raison)}${f.tel ? '<br>' + echap(f.tel) : ''}</p></div>`,
          pj: { filename: `Devis-${d.numero}.pdf`, content: pdf.toString('base64') } });
      }
      if (!ok) { await sb(`map_devis?id=eq.${d.id}`, { method: 'PATCH', prefer: 'return=minimal', body: JSON.stringify({ statut: 'echec_envoi' }) }); return res.status(502).json({ erreur: "Le devis est prêt mais l'envoi a échoué. Réessayez dans un instant.", numero: d.numero, lien }); }
      return res.status(200).json({ ok: true, numero: d.numero, lien, pdf: `${SITE}/api/map-devis?pdf=1&t=${d.token}` });
    }

    // ----- PDF d'un devis en brouillon (avant envoi), avec logo et mentions du compte -----
    if (b.action === 'brouillon') {
      const cle = String(b.cle || '');
      if (!/^[A-Za-z0-9_-]{10,}$/.test(cle)) return res.status(400).json({ erreur: 'Compte introuvable.' });
      if (!(await verifierLimite('map-devis-brouillon:' + ipDepuisRequete(req), 40, 600))) return res.status(429).json({ erreur: 'Trop de tentatives, réessayez plus tard.' });
      const c = (await sb(`map_comptes?cle=eq.${encodeURIComponent(cle)}&select=etat`))[0];
      if (!c) return res.status(404).json({ erreur: 'Compte introuvable.' });
      const f = c.etat?.factu || {};
      const dv = b.devis || {};
      const lignes = (Array.isArray(dv.lignes) ? dv.lignes : []).slice(0, 60).map((l) => [propre(l[0], 200), propre(l[1], 40), Number(l[2]) || 0, Number(l[3]) || 0]);
      if (!lignes.length) return res.status(400).json({ erreur: 'Le devis est vide.' });
      const pdf = await fabriquerPdf({ numero: 'BROUILLON', envoye_le: new Date(), client_nom: propre(dv.client, 120) || 'Client', client_adresse: propre(dv.adresse || dv.ville, 200), lignes, tva: Number(dv.tva) || 0, emetteur: { ...Object.fromEntries(['raison', 'adresse', 'siret', 'tva_intra', 'assureur', 'contrat', 'zone', 'mediateur_nom', 'mediateur_site'].map((k) => [k, '[à compléter]'])), ...Object.fromEntries(Object.entries(f).filter(([, v]) => v !== '' && v != null)), objet: propre(dv.objet, 200) || f.objet } });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="Devis-brouillon-${propre(dv.client, 40).replace(/[^A-Za-z0-9-]+/g, '-') || 'client'}.pdf"`);
      return res.status(200).send(pdf);
    }

    // ----- aperçu PDF pour l'artisan (vérifier ses mentions avant le 1er envoi) -----
    if (b.action === 'apercu') {
      const cle = String(b.cle || '');
      if (!/^[A-Za-z0-9_-]{10,}$/.test(cle)) return res.status(400).json({ erreur: 'Compte introuvable.' });
      if (!(await verifierLimite('map-devis-apercu:' + ipDepuisRequete(req), 20, 600))) return res.status(429).json({ erreur: 'Trop de tentatives, réessayez plus tard.' });
      const c = (await sb(`map_comptes?cle=eq.${encodeURIComponent(cle)}&select=etat`))[0];
      if (!c) return res.status(404).json({ erreur: 'Compte introuvable.' });
      const f = c.etat?.factu || {};
      const pdf = await fabriquerPdf({ numero: 'D-EXEMPLE', envoye_le: new Date(), client_nom: 'M. et Mme Exemple', client_adresse: '1 rue de l\'Exemple, 56000 Vannes', lignes: [['Exemple de prestation', '10 m²', 50, 500], ['Déplacement', 'forfait', 0, 60]], tva: 10, emetteur: { ...f, objet: 'Exemple de travaux' } });
      res.setHeader('Content-Type', 'application/pdf');
      return res.status(200).send(pdf);
    }
    return res.status(400).json({ erreur: 'Action inconnue.' });
  } catch (e) {
    console.error('map-devis :', e.message);
    return res.status(500).json({ erreur: 'Souci technique, réessayez dans un instant.' });
  }
}
