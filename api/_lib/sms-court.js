// /api/_lib/sms-court.js — 02/12/2026
// Réduit le coût des SMS : un SMS contenant un seul caractère hors alphabet GSM
// (emoji, apostrophe typographique ’, ê, ç…) est facturé en « Unicode » : 70 caractères
// par segment au lieu de 160, donc 2 à 5 fois plus cher. On remplace ces caractères
// et on coupe au nombre de segments voulu (1 segment = 160 car., 2 = 306).
const REMPLACE = { '’': "'", '‘': "'", '“': '"', '”': '"', '«': '"', '»': '"', '–': '-', '—': '-', '…': '...', '·': '-', ' ': ' ', ' ': ' ',
  'ê': 'e', 'ë': 'e', 'â': 'a', 'ä': 'a', 'î': 'i', 'ï': 'i', 'ô': 'o', 'û': 'u', 'ü': 'u', 'ç': 'c', 'œ': 'oe', 'Œ': 'OE',
  'À': 'A', 'Â': 'A', 'È': 'E', 'Ê': 'E', 'Ë': 'E', 'Î': 'I', 'Ï': 'I', 'Ô': 'O', 'Ù': 'U', 'Û': 'U', 'Ç': 'C' };
// Alphabet GSM 03.38 (de base + extension courante)
const GSM = "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà€[]{}|^~\\";
export function smsCourt(texte, segments = 1) {
  let t = String(texte || '').replace(/[’‘“”«»–—…·  êëâäîïôûüçœŒÀÂÈÊËÎÏÔÙÛÇ]/g, (c) => REMPLACE[c] ?? c);
  t = [...t].filter((c) => GSM.includes(c)).join('').replace(/ {2,}/g, ' ').trim();
  const max = segments <= 1 ? 160 : 153 * segments; // l'extension ([]{}|^~\€) compte double : marge
  return t.length > max ? t.slice(0, max - 3).trimEnd() + '...' : t;
}
