// /api/map-mail.js — branchement de la boîte mail de l'artisan (Skyeco l’assistant pro)
// Connexion IMAP par CODE D'APPLICATION (pas le mot de passe habituel) : marche avec
// Gmail, IONOS, Orange, Free, SFR, Yahoo, iCloud… sans validation Google.
//  POST { action:'connecter', cle, fournisseur, email, code, hote? }  → teste la connexion, enregistre (chiffré)
//  POST { action:'etat', cle }                                         → { connecte, email, pennylane_achats, erreur }
//  POST { action:'reglages', cle, pennylane_achats }                   → adresse ...@suppliers.pennylane.com
//  POST { action:'deconnecter', cle }
// Le code n'est jamais renvoyé au navigateur. La lecture se fait par /api/cron-map-mails.
import { verifierLimite, ipDepuisRequete } from './_lib/rate-limit.js';
import { urlEstAutorisee } from './_lib/ssrf-guard.js';
import { FOURNISSEURS, chiffrer, tester, sb } from './_lib/map-mail.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ erreur: 'Méthode non autorisée' });
  const b = req.body || {};
  const cle = String(b.cle || '');
  if (!/^[A-Za-z0-9_-]{10,}$/.test(cle)) return res.status(400).json({ erreur: 'Compte introuvable.' });
  if (!(await verifierLimite('map-mail-ip:' + ipDepuisRequete(req), 30, 600))) return res.status(429).json({ erreur: 'Trop de tentatives, réessayez plus tard.' });
  try {
    const compte = (await sb(`map_comptes?cle=eq.${encodeURIComponent(cle)}&select=cle`))[0];
    if (!compte) return res.status(404).json({ erreur: 'Compte introuvable.' });

    if (b.action === 'etat') {
      const m = (await sb(`map_mail?compte_cle=eq.${encodeURIComponent(cle)}&select=email,actif,pennylane_achats,derniere_erreur,dernier_releve`))[0];
      return res.status(200).json({ connecte: !!(m && m.actif), email: m?.email || null, pennylane_achats: m?.pennylane_achats || null, erreur: m?.derniere_erreur || null, dernier_releve: m?.dernier_releve || null });
    }
    if (b.action === 'deconnecter') {
      await sb(`map_mail?compte_cle=eq.${encodeURIComponent(cle)}`, { method: 'DELETE', prefer: 'return=minimal' });
      return res.status(200).json({ ok: true });
    }
    if (b.action === 'reglages') {
      const a = String(b.pennylane_achats || '').trim().toLowerCase();
      if (a && !/^[^\s@]+@suppliers\.pennylane\.com$/.test(a)) return res.status(400).json({ erreur: "L'adresse Pennylane des achats se termine par @suppliers.pennylane.com." });
      const r = await sb(`map_mail?compte_cle=eq.${encodeURIComponent(cle)}`, { method: 'PATCH', body: JSON.stringify({ pennylane_achats: a || null, maj: new Date().toISOString() }) });
      if (!r || !r.length) return res.status(400).json({ erreur: "Connectez d'abord votre messagerie." });
      return res.status(200).json({ ok: true });
    }
    if (b.action === 'connecter') {
      if (!(await verifierLimite('map-mail:' + ipDepuisRequete(req), 8, 3600))) return res.status(429).json({ erreur: 'Trop de tentatives, réessayez dans une heure.' });
      const email = String(b.email || '').trim().toLowerCase();
      const code = String(b.code || '').replace(/\s+/g, '');
      if (!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ erreur: 'Adresse mail invalide.' });
      if (code.length < 6 || code.length > 200) return res.status(400).json({ erreur: "Collez le code d'application." });
      const f = FOURNISSEURS[b.fournisseur];
      const hote = f ? f.hote : String(b.hote || '').trim().toLowerCase();
      if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(hote)) return res.status(400).json({ erreur: 'Indiquez le serveur IMAP de votre messagerie (ex. imap.monfournisseur.fr).' });
      if (!(await urlEstAutorisee(`https://${hote}`))) return res.status(400).json({ erreur: 'Ce serveur IMAP ne peut pas être utilisé.' });
      const t = await tester({ hote, utilisateur: email, mdp: code });
      if (!t.ok) return res.status(400).json({ erreur: t.erreur });
      await sb('map_mail?on_conflict=compte_cle', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: JSON.stringify({ compte_cle: cle, email, hote, port: 993, utilisateur: email, mdp_chiffre: chiffrer(code), actif: true, derniere_erreur: null, maj: new Date().toISOString() }) });
      return res.status(200).json({ ok: true, email });
    }
    return res.status(400).json({ erreur: 'Action inconnue.' });
  } catch (e) {
    console.error('map-mail :', e.message);
    return res.status(500).json({ erreur: 'Souci technique, réessayez dans un instant.' });
  }
}
