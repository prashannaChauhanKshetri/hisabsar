# Hisabsar web: the built app (SPA) and the hisabsar.com landing page, served by Caddy (Phase 0c).
#   docker buildx build --platform linux/amd64 -f infra/web.Dockerfile -t hisabsar-web:TAG .
FROM node:24-slim AS build
WORKDIR /repo
RUN corepack enable
COPY frontend/package.json frontend/pnpm-lock.yaml frontend/pnpm-workspace.yaml frontend/
RUN cd frontend && pnpm install --frozen-lockfile
COPY frontend/ frontend/
COPY shared/ shared/
COPY infra/caddy/ infra/caddy/
RUN cd frontend && pnpm build

FROM caddy:2.10-alpine
COPY infra/caddy/security-headers.caddy /etc/caddy/security-headers.caddy
COPY infra/caddy/Caddyfile.web /etc/caddy/Caddyfile
COPY site/ /srv/site/
COPY --from=build /repo/frontend/dist/ /srv/app/
