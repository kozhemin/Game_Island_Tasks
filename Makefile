.PHONY: dev-server dev-client build test docker-build docker-run start reset clean

DOCKER_IMAGE ?= island:latest
ENV_ARGS := $(if $(wildcard .env),--env-file .env,)

dev-server:
	cd server && go run ./cmd/server

dev-client:
	cd client && npm run dev

docker-build:
	docker build -f island/Dockerfile -t $(DOCKER_IMAGE) .

docker-run:
	docker run --rm -p 8099:8099 $(ENV_ARGS) -v "$(CURDIR)/data:/data" $(DOCKER_IMAGE)

start:
	./start.sh

reset:
	docker stop island >/dev/null 2>&1 || true
	rm -rf data
	./start.sh

test:
	cd server && go test ./...

build:
	cd client && npm ci && npm run build
	rm -rf server/internal/web/dist
	mkdir -p server/internal/web/dist
	cp -r client/dist/. server/internal/web/dist/
	cd server && go build -o ../bin/server ./cmd/server

clean:
	rm -rf bin client/dist data