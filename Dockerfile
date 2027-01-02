# syntax=docker/dockerfile:1

FROM node:24-bookworm AS web
WORKDIR /src
COPY site/package.json site/package-lock.json site/
COPY web/package.json web/package-lock.json web/
RUN npm ci --prefix site && npm ci --prefix web
COPY site site
COPY web web
COPY shared shared
COPY scripts/assemble-web.sh scripts/assemble-web.sh
COPY scripts/generate-static-catalog.mjs scripts/generate-static-catalog.mjs
COPY data data
COPY registry/src/avatars.js registry/src/avatars.js
COPY scripts/generate-404.mjs scripts/generate-404.mjs
COPY scripts/generate-seo.mjs scripts/generate-seo.mjs
COPY .version .version
RUN sh scripts/assemble-web.sh

FROM golang:1.27.5-bookworm AS build
WORKDIR /src
ENV CGO_ENABLED=0
COPY go.mod ./
COPY cmd ./cmd
COPY internal ./internal
COPY data ./data
RUN go build -trimpath -ldflags="-s -w" -o /llmcake ./cmd/llmcake

FROM scratch
COPY --from=build /llmcake /llmcake
COPY --from=web /src/web/dist /web
USER 65532:65532
ENTRYPOINT ["/llmcake"]
