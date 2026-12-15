#!/usr/bin/env bash
# Remplace Vercel Cron (0 5 * * *) : tâche quotidienne (e-mail du matin, sauvegarde, purge).
# Installée par `install.sh --cron` (seulement à la bascule, quand le cron Vercel est retiré).
# Le jeton est lu dans le conteneur : il n'apparaît ni dans la crontab ni dans les journaux.
set -euo pipefail
D=docker; $D info >/dev/null 2>&1 || D="sudo docker"
$D exec lodge-site sh -c 'wget -q -O - --header "Authorization: Bearer $CRON_SECRET" http://127.0.0.1:4321/api/cron/daily'
echo
