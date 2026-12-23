// petitepart.com : la racine affiche l'appli Petite Part (public/petitepart/index.html).
// Sans middleware, public/index.html (l'accueil Skyeco) passerait avant les rewrites.
import { rewrite, next } from '@vercel/edge';

export const config = { matcher: ['/', '/applis', '/contact-chantier', '/contact-chantier/demo', '/mon-assistant-pro', '/assistant-pro', '/post'] };

export default function middleware(req) {
  const host = (req.headers.get('host') || '').toLowerCase();
  const path = new URL(req.url).pathname;
  // Applis Skyeco : sans la barre finale, les liens relatifs de l'appli ne marchent pas.
  if (path === '/contact-chantier' || path === '/mon-assistant-pro' || path === '/assistant-pro' || path === '/post') {
    const u = new URL(req.url); u.pathname = path + '/'; return Response.redirect(u, 308);
  }
  if (path === '/contact-chantier/demo') {
    const u = new URL(req.url); u.pathname = '/contact-chantier/demo.html'; return Response.redirect(u, 308);
  }
  if (host === 'petitepart.com') return rewrite(new URL('/petitepart/index.html', req.url));
  // skyeco.fr : l'accueil renvoie directement sur /inscription (demande de Cyrille, 21/12/2026) ; les autres applis restent sur /applis.
  // Ancien accueil (l'assistant pro) : public/mon-assistant-pro/index.html.
  if (host === 'www.skyeco.fr' || host === 'skyeco.fr') {
    // 23/12/2026 : même page, mais servie directement sur skyeco.fr/ (avant : redirection 302), pour que Google référence l'accueil.
    if (path === '/') { const u = new URL('https://salesflow-ecosky.vercel.app/visite.html'); u.search = new URL(req.url).search; u.searchParams.set('mode', 'inscription'); return rewrite(u); }
    if (path === '/applis') return rewrite(new URL('/applis.html', req.url));
  }
  // easyrock.skyeco.fr : la racine affiche la documentation easyRock (public/easyrock/index.html).
  if (host === 'easyrock.skyeco.fr') return rewrite(new URL('/easyrock/index.html', req.url));
  return next();
}
