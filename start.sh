#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -f .env ]; then
  cp .env.example .env
  echo ">>> Создан .env из примера — поправь пары логин/пароль: $(pwd)/.env"
fi

docker build -f island/Dockerfile -t island:latest .

docker rm -f island >/dev/null 2>&1 || true
docker run -d --rm --name island \
  --publish 8099:8099 \
  --env-file .env \
  --volume "$(pwd)/data:/data" \
  island:latest

LAN_IP="$(ipconfig getifaddr en0 2>/dev/null || echo "<IP компьютера>")"

echo ""
echo ">>> Остров дел запущен: http://localhost:8099"
echo ">>> С iPad в той же сети: http://${LAN_IP}:8099"
echo ">>> Логи:  docker logs -f island"
echo ">>> Остановить: docker stop island"