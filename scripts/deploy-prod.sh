#!/usr/bin/env bash
# Publica no servidor de produção (garimpo.fabrasoftware.com.br).
#   scripts/deploy-prod.sh              publica a origin/main
#   scripts/deploy-prod.sh minha-branch publica outra branch/commit
# Exporta o ref limpo (sem node_modules, .env, dados), junta os arquivos de
# produção, envia por rsync e reconstrói os containers no servidor.
set -euo pipefail

HOST="${DEPLOY_HOST:-fabra-prod}"
DEST="${DEPLOY_DIR:-/var/www/garimpo}"
REF="${1:-origin/main}"

cd "$(dirname "$0")/.."
git fetch -q origin
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

echo "▸ Publicando $REF ($(git rev-parse --short "$REF"))"
git archive "$REF" | tar -x -C "$TMP"
# Arquivos de produção: usa os do ref; se ainda não foram commitados, os da pasta atual.
for f in Dockerfile.prod docker-compose.prod.yml .dockerignore; do
  [ -f "$TMP/$f" ] || cp "$f" "$TMP/$f"
done

rsync -az --delete \
  --exclude .env --exclude dados \
  --exclude 'servicos/*/.local' --exclude 'servicos/*/.sessao' --exclude 'servicos/*/.vozes' \
  "$TMP"/ "$HOST:$DEST/"
echo "▸ Código enviado. Construindo no servidor..."

ssh "$HOST" "cd $DEST && docker compose -f docker-compose.prod.yml up -d --build 2>&1 | tail -8"
echo "▸ Aguardando o sistema ficar saudável..."
ssh "$HOST" 'for i in $(seq 1 30); do s=$(docker inspect -f "{{.State.Health.Status}}" garimpo-sistema 2>/dev/null); [ "$s" = healthy ] && break; sleep 5; done; echo "garimpo-sistema: $s"; docker logs --tail 40 garimpo-sistema 2>&1 | grep -E "in sync|Ready|P1|Error" | tail -3'
curl -s -o /dev/null -w "▸ https://garimpo.fabrasoftware.com.br → HTTP %{http_code}\n" https://garimpo.fabrasoftware.com.br/
