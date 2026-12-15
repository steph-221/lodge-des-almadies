import type { APIRoute } from 'astro';
import { getContent } from '../lib/content';
import { LANGS, localePath } from '../lib/i18n';

export const prerender = false;

const ORIGIN = 'https://lodgedesalmadies.com';

// Chaque page existe en français (racine), en anglais (/en/) et en espagnol (/es/) ; on le signale à Google avec les liens hreflang.
export const GET: APIRoute = async () => {
  const c = await getContent();
  const paths = ['/', '/hotel/', '/tarifs/', '/tarifs/seminaire/', '/services/', '/seminaires/', '/restaurant/', '/boutiques/', '/galerie/', '/faq/', '/contact/', ...c.rooms.map((r) => `/chambres/${r.slug}/`)];
  const loc = (l: (typeof LANGS)[number], p: string) => localePath(l, p);
  const entry = (l: (typeof LANGS)[number], p: string) =>
    `<url><loc>${ORIGIN}${loc(l, p)}</loc>` +
    LANGS.map((x) => `<xhtml:link rel="alternate" hreflang="${x}" href="${ORIGIN}${loc(x, p)}"/>`).join('') +
    `<xhtml:link rel="alternate" hreflang="x-default" href="${ORIGIN}${p}"/></url>`;
  const xml = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${paths.flatMap((p) => LANGS.map((l) => entry(l, p))).join('')}</urlset>`;
  return new Response(xml, { headers: { 'content-type': 'application/xml' } });
};
