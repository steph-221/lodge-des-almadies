# Image du site pour la VM Oracle (Node, adaptateur @astrojs/node), derrière Caddy.
# Construite sur la VM par deploy/oracle/install.sh. Image légère (Alpine) : la VM a peu de place.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# Noms publics de confiance (voir astro.config.mjs), connus au moment du build.
ARG LODGE_HOSTS=""
ENV DEPLOY_TARGET=node LODGE_HOSTS=${LODGE_HOSTS}
RUN npm run build \
 && npm prune --omit=dev --no-audit --no-fund \
 # Outils de build et adaptateur Vercel inutiles à l'exécution
 && rm -rf node_modules/@astrojs/vercel node_modules/@vercel/nft node_modules/@vercel/routing-utils \
           node_modules/esbuild node_modules/@esbuild node_modules/rollup node_modules/@rollup \
           node_modules/typescript node_modules/vite/dist/node/chunks/*.map 2>/dev/null || true

FROM node:22-alpine AS runtime
ARG LODGE_HOSTS=""
LABEL lodge.hosts="${LODGE_HOSTS}"
WORKDIR /app
ENV NODE_ENV=production DEPLOY_TARGET=node HOST=0.0.0.0 PORT=4321
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
# Migrations de la base (node db/migrate.mjs, lancées par install.sh)
COPY --from=build /app/db ./db
# Contenu et photos locales (si Blob/Drive absents) : volume monté sur /app/.data
RUN mkdir -p /app/.data && chown -R node:node /app/.data
USER node
EXPOSE 4321
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -q -O /dev/null http://127.0.0.1:4321/ || exit 1
CMD ["node", "dist/server/entry.mjs"]
