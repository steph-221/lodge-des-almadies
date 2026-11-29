# Image du site pour le serveur Oracle (Node, adaptateur @astrojs/node). Construire : docker compose build
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ENV DEPLOY_TARGET=node
RUN npm run build

FROM node:22-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production DEPLOY_TARGET=node HOST=0.0.0.0 PORT=4321
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
# Contenu modifié depuis /admin quand Vercel Blob n'est pas utilisé : volume monté sur /app/.data
RUN mkdir -p /app/.data && chown -R node:node /app/.data
USER node
EXPOSE 4321
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:4321/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/server/entry.mjs"]
