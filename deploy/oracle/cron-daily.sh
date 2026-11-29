#!/usr/bin/env bash
# Remplace Vercel Cron (0 5 * * *) : appelle la tâche quotidienne (e-mail du matin, sauvegarde, purge).
# Installation : crontab -e  →  0 5 * * * /home/ubuntu/lodge-des-almadies/deploy/oracle/cron-daily.sh >> /var/log/lodge-cron.log 2>&1
set -euo pipefail
cd "$(dirname "$0")/../.."
SECRET=$(grep -E '^CRON_SECRET=' deploy/oracle/.env | cut -d= -f2-)
curl -fsS -X GET -H "Authorization: Bearer ${SECRET}" http://127.0.0.1:4321/api/cron/daily
echo
