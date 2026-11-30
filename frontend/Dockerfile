# syntax=docker/dockerfile:1
# Built from the repo root (docker-compose.yml): the site is the blog (blog/) at / and the app (frontend/) at /app/.
FROM node:22-alpine AS build
# not /app: Vite confuses /app/index.html with the app page's URL /app/index.html
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json frontend/
COPY blog/package.json blog/package-lock.json blog/
RUN cd frontend && npm ci && cd ../blog && npm ci
COPY frontend frontend
COPY blog blog
RUN cd frontend && npm run build && cd ../blog && npm run build

FROM caddy:2-alpine
COPY frontend/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /build/frontend/dist /srv
COPY --from=build /build/blog/dist /srv
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1/ >/dev/null || exit 1
