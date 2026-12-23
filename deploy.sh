#!/usr/bin/env bash
# Publica o jogo no servidor Docker por SSH. O destino vem do .env (veja .env.example).
set -euo pipefail
cd "$(dirname "$0")"
[ -f .env ] || { echo "Falta o .env (copie de .env.example)"; exit 1; }
. ./.env
: "${TUNNEL_TOKEN:?defina TUNNEL_TOKEN no .env}" "${DEPLOY_HOST:?defina DEPLOY_HOST no .env}"
# DEPLOY_SSH_OPTS sem aspas de propósito: são várias opções.
run() { ssh -o ConnectTimeout=10 ${DEPLOY_SSH_OPTS:-} "$DEPLOY_HOST" "$@"; }

run 'mkdir -p ~/licensed-game'
tar czf - package.json server.js public Dockerfile .dockerignore docker-compose.yml .env |
  run 'umask 077; tar xzf - --no-same-permissions -C ~/licensed-game'
run 'cd ~/licensed-game && chmod -R a+rX public server.js package.json && docker compose up -d --build && sleep 6 && docker compose ps && docker compose logs --tail 20 tunnel'
