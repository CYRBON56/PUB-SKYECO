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
  // skyeco.fr : l'accueil montre uniquement Skyeco, l'assistant pro ; toutes les autres applis sont sur /applis.
  if (host === 'www.skyeco.fr' || host === 'skyeco.fr') {
    if (path === '/') return rewrite(new URL('/mon-assistant-pro/index.html', req.url));
    if (path === '/applis') return rewrite(new URL('/applis.html', req.url));
  }
  // easyrock.skyeco.fr : la racine affiche la documentation easyRock (public/easyrock/index.html).
  if (host === 'easyrock.skyeco.fr') return rewrite(new URL('/easyrock/index.html', req.url));
  return next();
}
