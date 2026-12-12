// api/_lib/ssrf-guard.js
// Garde-fou SSRF partagé : avant qu'un endpoint serveur n'aille chercher une
// URL fournie par l'appelant (site existant d'un artisan, photo externe à
// réhéberger, etc.), on vérifie que l'adresse résolue n'est pas un hôte
// interne/privé (réseau local Vercel, métadonnées cloud 169.254.169.254,
// etc.) — sinon le serveur peut être détourné pour sonder ou atteindre un
// service interne à sa place.
//
// Même technique déjà utilisée par api/suggerer-mots-cles.js et
// api/social-generate-caption.js (correctifs du 09/12/2026) ; centralisée
// ici pour les nouveaux endpoints plutôt que recopiée une fois de plus.

import dns from 'dns/promises';
import net from 'net';

export function estIpPrivee(ip) {
  if (net.isIP(ip) === 0) return true; // IP invalide = on refuse par prudence
  const parties = ip.split('.').map(Number);
  if (parties.length === 4) {
    const [a, b] = parties;
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 169 && b === 254) return true; // lien-local, dont métadonnées cloud
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 0) return true;
  } else {
    const norm = ip.toLowerCase();
    if (norm === '::1') return true;
    if (norm.startsWith('fe80:')) return true;
    if (norm.startsWith('fc') || norm.startsWith('fd')) return true;
  }
  return false;
}

/**
 * @param {string} urlBrute
 * @returns {Promise<boolean>} true si l'URL peut être récupérée en sécurité
 *   (http/https, hôte résolvant vers une IP publique uniquement).
 */
export async function urlEstAutorisee(urlBrute) {
  try {
    const url = new URL(urlBrute);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
    const adresses = await dns.lookup(url.hostname, { all: true });
    if (!adresses.length) return false;
    return !adresses.some((a) => estIpPrivee(a.address));
  } catch (e) {
    return false;
  }
}
