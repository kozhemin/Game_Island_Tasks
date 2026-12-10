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
WORKDIR /app
COPY --from=builder /build/island /app/island
ENV PORT=8099
ENV DATA_DIR=/data
EXPOSE 8099
VOLUME ["/data"]
ENTRYPOINT ["/app/island"]