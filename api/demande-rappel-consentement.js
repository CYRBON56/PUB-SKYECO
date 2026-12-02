// api/demande-rappel-consentement.js
//
// POST /api/demande-rappel-consentement
// body: { nom, entreprise, metier, telephone, email, consentement, site }
//
// Un artisan demande à être rappelé par Léa, l'assistante virtuelle (IA) de
// Skyeco. On n'enregistre la demande QUE si la case de consentement a été
// cochée (jamais pré-cochée côté page). Le texte accepté est celui du serveur
// (TEXTE_CONSENTEMENT ci-dessous, versionné), pas celui envoyé par le
// navigateur, pour garder une preuve fiable : date, heure, texte, version,
// page, IP, navigateur.
//
// Seuls les numéros de cette table peuvent être appelés en sortant par les
// agents IA (condition posée par ThunderPhone le 01/12/2026).
//
// Variables d'environnement : SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
// RESEND_API_KEY, ADMIN_EMAIL (destinataire de l'alerte)

import { createClient } from '@supabase/supabase-js';
import { verifierLimite, ipDepuisRequete } from './_lib/rate-limit.js';

export const VERSION_TEXTE = '2026-12-02';
export const TEXTE_CONSENTEMENT =
  "J'accepte d'être rappelé(e) par Léa, l'assistante virtuelle (IA) de Skyeco, " +
  "au numéro indiqué, au sujet de Skyeco, l'assistant pro. Je peux retirer mon " +
  "accord à tout moment, en le disant pendant l'appel ou en écrivant à Skyeco depuis skyeco.fr.";

function nettoyer(v, max = 120) {
  return String(v || '').replace(/[<>]/g, '').trim().slice(0, max);
}

function telephoneValide(t) {
  const d = String(t || '').replace(/\D/g, '');
  return (d.length === 10 && d.startsWith('0')) || (d.length === 11 && d.startsWith('33'));
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Méthode non autorisée' });
  }

  const ip = ipDepuisRequete(req);
  if (!(await verifierLimite('rappel-consentement:' + ip, 5, 3600))) {
    return res.status(429).json({ success: false, error: 'Trop de demandes. Réessayez plus tard.' });
  }

  const b = req.body || {};
  // Champ piège invisible : rempli seulement par les robots.
  if (b.site) return res.status(200).json({ success: true });

  const nom = nettoyer(b.nom);
  const telephone = nettoyer(b.telephone, 30);
  if (!nom || !telephoneValide(telephone)) {
    return res.status(400).json({ success: false, error: 'Nom et numéro de téléphone valides requis.' });
  }
  if (b.consentement !== true) {
    return res.status(400).json({ success: false, error: 'Cochez la case pour accepter d’être rappelé.' });
  }

  const ligne = {
    nom,
    entreprise: nettoyer(b.entreprise) || null,
    metier: nettoyer(b.metier, 80) || null,
    telephone,
    email: nettoyer(b.email, 160) || null,
    consentement: true,
    texte_accepte: TEXTE_CONSENTEMENT,
    version_texte: VERSION_TEXTE,
    page_url: nettoyer(req.headers.referer, 300) || null,
    ip,
    user_agent: nettoyer(req.headers['user-agent'], 300) || null,
  };

  try {
    const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
    const { error } = await supabase.from('rappel_consentements').insert(ligne);
    if (error) throw error;

    // Alerte à l'admin (sans bloquer la réponse en cas d'échec)
    if (process.env.ADMIN_EMAIL && process.env.RESEND_API_KEY) {
      try {
        await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: 'Skyeco <notifications@ecoskybyrms.fr>',
            to: [process.env.ADMIN_EMAIL],
            subject: `📞 Demande de rappel (accord IA) — ${nom}`,
            html:
              `<p><b>${nom}</b>${ligne.entreprise ? ' — ' + ligne.entreprise : ''}` +
              `${ligne.metier ? ' (' + ligne.metier + ')' : ''}<br>Tél : ${telephone}` +
              `${ligne.email ? '<br>Mail : ' + ligne.email : ''}</p>` +
              `<p>A coché : « ${TEXTE_CONSENTEMENT} » (version ${VERSION_TEXTE})</p>`,
          }),
        });
      } catch (e) {
        console.error('Alerte mail rappel-consentement :', e);
      }
    }

    return res.status(200).json({ success: true });
  } catch (err) {
    console.error('Erreur demande-rappel-consentement :', err);
    return res.status(500).json({ success: false, error: "La demande n'a pas pu être enregistrée." });
  }
}
