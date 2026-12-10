#!/bin/sh
# Точка входа «Остров дел».
# В Home Assistant опции приложения лежат в /data/options.json, а сервер читает
# настройки только из переменных окружения (server/internal/config/config.go).
# Скрипт перекладывает опции в переменные окружения и запускает сервер.
# Локально (без options.json) просто запускает сервер с переданным окружением.
set -eu

OPTIONS_FILE="${OPTIONS_FILE:-/data/options.json}"

if [ -f "$OPTIONS_FILE" ] && command -v jq >/dev/null 2>&1; then
    for option in parent_login parent_password child_login child_password; do
        key=$(printf '%s' "$option" | tr '[:lower:]' '[:upper:]')
        # Уже выставленная переменная окружения имеет приоритет над опцией.
        if [ -z "$(printenv "$key" 2>/dev/null || true)" ]; then
            value=$(jq -r --arg option "$option" '.[$option] // empty' "$OPTIONS_FILE" 2>/dev/null || true)
            if [ -n "$value" ]; then
                export "$key=$value"
            fi
        fi
    done
fi

exec /app/island
