# syntax=docker/dockerfile:1
# Образ «Остров дел» для Home Assistant (и для локального запуска через make docker-build).
# Контекст сборки — корень репозитория (там client/ и server/):
#   docker build -f island/Dockerfile .
# Multi-arch: amd64 и aarch64 собираются нативно на отдельных раннерах GitHub Actions,
# поэтому GOOS/GOARCH не задаются — go build берёт архитектуру хоста.

FROM node:22-alpine AS client
WORKDIR /build
COPY client/package.json client/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY client/ ./
RUN npm run build

FROM golang:1.26-alpine AS builder
WORKDIR /build
COPY server/go.mod server/go.sum ./
RUN go mod download
COPY server/ ./
COPY --from=client /build/dist ./internal/web/dist
RUN CGO_ENABLED=0 go build -ldflags="-s -w" -o /build/island ./cmd/server

FROM alpine:3.20
# jq нужен island/run.sh: опции add-on читаются из /data/options.json
RUN apk add --no-cache jq
WORKDIR /app
COPY --from=builder /build/island /app/island
COPY island/run.sh /app/run.sh
RUN chmod +x /app/run.sh
ENV PORT=8099 \
    DATA_DIR=/data
EXPOSE 8099
VOLUME ["/data"]
LABEL io.hass.type="app"
ENTRYPOINT ["/app/run.sh"]
