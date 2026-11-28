// /api/cron-commissions-freelance.js — le 1er de chaque mois (vercel.json)
// Clôture les commissions des freelances du mois écoulé :
//  1) fixe le taux de la commission récurrente selon le palier atteint ce jour-là
//     (nombre de clients du freelance abonnés et à jour), appliqué à tous ses clients ;
//  2) envoie à Cyrille un SMS récapitulatif : montant à virer à chaque freelance.
// Le virement se fait ensuite à la main depuis Qonto, puis « Marquer versé » dans
// l'admin (skyeco.fr/admin/standard.html#freelances).
// Test manuel : GET ?mois=2026-11 avec Authorization: Bearer CRON_SECRET.
import { createClient } from '@supabase/supabase-js';
import twilio from 'twilio';
import { moisDe } from './_lib/commissions-freelance.js';

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

export default async function handler(req, res) {
  if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).json({ erreur: 'Non autorisé' });
  const d = new Date(); d.setDate(15); d.setMonth(d.getMonth() - 1);
  const mois = /^\d{4}-\d{2}$/.test(String(req.query?.mois || '')) ? req.query.mois : moisDe(d);
  const { data: lignes, error } = await supabase.from('freelance_commissions').select('id,freelance_id,type,base_ht,montant').eq('mois', mois);
  if (error) return res.status(500).json({ erreur: error.message });
  const ids = [...new Set((lignes || []).map((l) => l.freelance_id))];
  const recap = [];
  for (const fid of ids) {
    const { data: t } = await supabase.rpc('freelance_taux', { p_freelance: fid });
    const taux = Number(t) || 15;
    let total = 0;
    for (const l of lignes.filter((x) => x.freelance_id === fid)) {
      let montant = Number(l.montant || 0);
      if (l.type === 'recurrente') {
        montant = Math.round(Number(l.base_ht) * taux) / 100;
        await supabase.from('freelance_commissions').update({ taux, montant }).eq('id', l.id).is('versee_le', null);
      }
      total += montant;
    }
    const { data: f } = await supabase.from('freelances').select('prenom,nom').eq('id', fid).maybeSingle();
    recap.push({ freelance: `${f?.prenom || ''} ${f?.nom || ''}`.trim(), taux, total: Math.round(total * 100) / 100 });
  }
  if (recap.length && process.env.TWILIO_ACCOUNT_SID) {
    const eur = (n) => n.toFixed(2).replace('.', ',') + ' €';
    const corps = `Skyeco — commissions freelances ${mois} à virer (HT) :\n` + recap.map((r) => `${r.freelance} : ${eur(r.total)} (taux ${r.taux} %)`).join('\n') + `\nDétail : https://www.skyeco.fr/admin/standard.html#freelances`;
    try {
      await twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN).messages.create({ to: process.env.ADMIN_PHONE || '+33645688394', from: process.env.TWILIO_FROM_NUMBER || '+15715873896', body: corps });
    } catch (e) { console.error('SMS commissions :', e.message); }
  }
  return res.status(200).json({ ok: true, mois, recap });
}
