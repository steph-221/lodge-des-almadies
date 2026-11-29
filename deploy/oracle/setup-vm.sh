#!/usr/bin/env bash
# Préparation d'une VM Oracle Ubuntu neuve (une seule fois) : Docker, pare-feu minimal, mises à jour de sécurité.
set -euo pipefail
sudo apt-get update && sudo apt-get -y upgrade
sudo apt-get install -y ca-certificates curl git unattended-upgrades ufw
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER"
# Seul SSH est ouvert : le site passe par Cloudflare Tunnel (connexion sortante), pas de port 80/443 à exposer.
sudo ufw default deny incoming && sudo ufw default allow outgoing
sudo ufw allow OpenSSH && sudo ufw --force enable
echo "Reconnectez-vous en SSH pour activer le groupe docker."
