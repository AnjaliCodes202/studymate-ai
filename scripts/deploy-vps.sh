#!/usr/bin/env bash
set -euo pipefail

# One-time Ubuntu / Debian cloud VPS bootstrap script for StudyMate.
# Sets up Docker Engine, firewall rules, secure random secrets, free HTTPS
# (via Caddy + custom domain or <IP>.sslip.io), and starts all containers.

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"

echo "==> Checking Docker installation..."
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER" || true
fi

if command -v ufw >/dev/null 2>&1; then
  echo "==> Configuring firewall ports (22, 80, 443)..."
  sudo ufw allow OpenSSH >/dev/null 2>&1 || sudo ufw allow 22/tcp >/dev/null 2>&1 || true
  sudo ufw allow 80/tcp >/dev/null 2>&1 || true
  sudo ufw allow 443/tcp >/dev/null 2>&1 || true
  sudo ufw allow 443/udp >/dev/null 2>&1 || true
fi

# Oracle Cloud Ubuntu images block ports 80/443 in iptables by default.
if command -v iptables >/dev/null 2>&1; then
  for spec in "tcp 80" "tcp 443" "udp 443"; do
    proto="${spec%% *}"
    port="${spec##* }"
    if ! sudo iptables -C INPUT -p "$proto" --dport "$port" -j ACCEPT >/dev/null 2>&1; then
      sudo iptables -I INPUT 1 -p "$proto" --dport "$port" -j ACCEPT >/dev/null 2>&1 || true
    fi
  done
  if command -v netfilter-persistent >/dev/null 2>&1; then
    sudo netfilter-persistent save >/dev/null 2>&1 || true
  fi
fi

if [ ! -f .env ]; then
  echo "==> Creating production .env from .env.prod.example..."
  cp .env.prod.example .env

  PUBLIC_IP="$(curl -fsS https://api.ipify.org || hostname -I | awk '{print $1}')"
  DEFAULT_DOMAIN="${PUBLIC_IP}.sslip.io"
  read -r -p "Domain name (press Enter to use free HTTPS hostname ${DEFAULT_DOMAIN}): " INPUT_DOMAIN
  SITE_DOMAIN="${INPUT_DOMAIN:-$DEFAULT_DOMAIN}"

  read -r -p "Groq API key (optional, from console.groq.com/keys, Enter to configure later): " INPUT_GROQ_KEY

  JWT_SECRET="$(openssl rand -hex 32)"
  JWT_REFRESH_SECRET="$(openssl rand -hex 32)"
  GATEWAY_SERVICE_TOKEN="$(openssl rand -hex 32)"
  GOOGLE_OAUTH_STATE_SECRET="$(openssl rand -hex 32)"
  CLASSROOM_TOKEN_ENCRYPTION_KEY="$(openssl rand -hex 32)"

  sed -i "s|^SITE_ADDRESS=.*|SITE_ADDRESS=${SITE_DOMAIN}|" .env
  sed -i "s|^FRONTEND_URL=.*|FRONTEND_URL=https://${SITE_DOMAIN}|" .env
  sed -i "s|^VITE_API_URL=.*|VITE_API_URL=https://${SITE_DOMAIN}/api/v1|" .env
  sed -i "s|^GOOGLE_REDIRECT_URI=.*|GOOGLE_REDIRECT_URI=https://${SITE_DOMAIN}/api/classroom/callback|" .env
  sed -i "s|^JWT_SECRET=.*|JWT_SECRET=${JWT_SECRET}|" .env
  sed -i "s|^JWT_REFRESH_SECRET=.*|JWT_REFRESH_SECRET=${JWT_REFRESH_SECRET}|" .env
  sed -i "s|^GATEWAY_SERVICE_TOKEN=.*|GATEWAY_SERVICE_TOKEN=${GATEWAY_SERVICE_TOKEN}|" .env
  sed -i "s|^GOOGLE_OAUTH_STATE_SECRET=.*|GOOGLE_OAUTH_STATE_SECRET=${GOOGLE_OAUTH_STATE_SECRET}|" .env
  sed -i "s|^CLASSROOM_TOKEN_ENCRYPTION_KEY=.*|CLASSROOM_TOKEN_ENCRYPTION_KEY=${CLASSROOM_TOKEN_ENCRYPTION_KEY}|" .env

  if [ -n "$INPUT_GROQ_KEY" ]; then
    sed -i "s|^QWEN_API_KEY=.*|QWEN_API_KEY=${INPUT_GROQ_KEY}|" .env
  fi

  echo "==> Generated .env for https://${SITE_DOMAIN}"
fi

echo "==> Building and starting StudyMate production stack..."
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build --wait --remove-orphans
docker compose -f docker-compose.yml -f docker-compose.prod.yml ps

echo ""
echo "StudyMate is live! Open the URL configured in SITE_ADDRESS (https://<your-domain>)."
