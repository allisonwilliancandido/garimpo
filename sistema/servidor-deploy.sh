#!/usr/bin/env bash
# Roda NO SERVIDOR (instalado em /usr/local/sbin/garimpo-deploy).
# É o único comando que a chave SSH do GitHub Actions pode executar.
# Busca a origin/main, atualiza /var/www/garimpo e reconstrói os containers.
set -euo pipefail

REPO="https://github.com/allisonwilliancandido/garimpo.git"
SRC=/var/www/garimpo-src
DEST=/var/www/garimpo

exec 9>/var/lock/garimpo-deploy.lock
flock -n 9 || { echo "Já existe um deploy em andamento."; exit 1; }

[ -d "$SRC/.git" ] || git clone -q "$REPO" "$SRC"
cd "$SRC"
git fetch -q origin main
git reset -q --hard origin/main
echo "▸ Deploy da main: $(git log -1 --format='%h %s')"

# Trava de segurança: sem os arquivos de produção, o rsync --delete os apagaria.
for f in Dockerfile.prod docker-compose.prod.yml; do
  [ -f "$f" ] || { echo "Falta $f na main; deploy cancelado."; exit 1; }
done

rsync -a --delete \
  --exclude .git --exclude .env --exclude dados \
  --exclude 'servicos/*/.local' --exclude 'servicos/*/.sessao' --exclude 'servicos/*/.vozes' \
  "$SRC"/ "$DEST"/

cd "$DEST"
docker compose -f docker-compose.prod.yml up -d --build 2>&1 | tail -10

echo "▸ Aguardando o sistema ficar saudável..."
s=starting
for _ in $(seq 1 36); do
  s=$(docker inspect -f '{{.State.Health.Status}}' garimpo-sistema 2>/dev/null || echo ausente)
  [ "$s" = healthy ] && break
  sleep 5
done
echo "garimpo-sistema: $s"
if [ "$s" != healthy ]; then
  docker logs --tail 30 garimpo-sistema 2>&1 | sed -E 's#postgresql://[^ ]*#postgresql://***#g'
  exit 1
fi
echo "▸ Deploy concluído."
