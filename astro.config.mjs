import { defineConfig } from 'astro/config';

// Cible de déploiement : Vercel par défaut ; DEPLOY_TARGET=node pour le serveur Oracle (voir docs/MIGRATION_ORACLE.md).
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
  // Derrière Caddy (VM Oracle) le serveur Node voit du HTTP interne : on déclare les noms publics de confiance pour
  // qu'Astro lise X-Forwarded-Proto/Host (sinon les formulaires sont refusés et les cookies perdent « Secure »).
  // LODGE_HOSTS (liste séparée par des virgules) est passé au build par deploy/oracle/install.sh.
  ...(target === 'node' && {
    security: {
      allowedDomains: [
        ...new Set(['lodgedesalmadies.com', 'www.lodgedesalmadies.com',
          ...(process.env.LODGE_HOSTS ?? '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean)]),
      ].map((hostname) => ({ hostname, protocol: 'https' })),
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
