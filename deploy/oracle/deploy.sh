#!/usr/bin/env bash
# Mise à jour du site sur le serveur Oracle. À lancer depuis la racine du dépôt : bash deploy/oracle/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
[ -f deploy/oracle/.env ] || { echo "deploy/oracle/.env manquant (voir .env.example)"; exit 1; }
git pull --ff-only
docker compose build site
docker compose --profile tools run --rm migrate
docker compose up -d site tunnel
docker compose ps
for i in $(seq 1 15); do
  curl -fsS -o /dev/null http://127.0.0.1:4321/ && { echo "Site en ligne."; exit 0; }
  sleep 2
done
echo "Le site ne répond pas : docker compose logs --tail=100 site"; exit 1
