import { defineConfig } from 'astro/config';

// Cible de déploiement : Vercel par défaut ; DEPLOY_TARGET=node pour le serveur Oracle (voir docs/MIGRATION_ORACLE_CLOUDFLARE.md).
const target = process.env.DEPLOY_TARGET === 'node' ? 'node' : 'vercel';
const adapter =
  target === 'node'
    ? (await import('@astrojs/node')).default({ mode: 'standalone' })
    : (await import('@astrojs/vercel')).default({ maxDuration: 60 });

// Rendu serveur : le contenu (prix, textes, photos) est modifiable depuis /admin.
export default defineConfig({
  site: 'https://lodgedesalmadies.com',
  output: 'server',
  adapter,
  // Derrière Cloudflare Tunnel le serveur Node voit du HTTP interne : on déclare les domaines publics de confiance
  // (sinon Astro refuse les envois de formulaires, car l'origine https ne correspond pas à l'URL vue en http).
  ...(target === 'node' && {
    security: {
      allowedDomains: [
        { hostname: 'lodgedesalmadies.com', protocol: 'https' },
        { hostname: 'www.lodgedesalmadies.com', protocol: 'https' },
        { hostname: 'preview.lodgedesalmadies.com', protocol: 'https' },
      ],
    },
  }),
  // Anciennes adresses anglaises (mots français) -> adresses anglaises.
  redirects: {
    '/en/tarifs': '/en/rates/',
    '/en/tarifs/': '/en/rates/',
    '/en/tarifs/seminaire': '/en/rates/meetings-events/',
    '/en/tarifs/seminaire/': '/en/rates/meetings-events/',
    '/en/seminaires': '/en/meetings-events/',
    '/en/seminaires/': '/en/meetings-events/',
    '/en/chambres/[slug]': '/en/rooms/[slug]/',
    '/en/galerie': '/en/gallery/',
    '/en/galerie/': '/en/gallery/',
  },
});
