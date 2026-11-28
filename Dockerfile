# syntax=docker/dockerfile:1
# Production images for the API and the background worker (Render). Build targets:
#   docker build --target api    -t devlance-api .
#   docker build --target worker -t devlance-worker .
# The web app is not built here; it is a static site deployed to Vercel.

FROM node:26-bookworm-slim AS build
WORKDIR /app
ENV CI=true
COPY package.json package-lock.json .nvmrc ./
COPY packages/config/package.json packages/config/
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --ignore-scripts=false --workspace @devlance/shared --workspace @devlance/api --include-workspace-root
COPY packages ./packages
COPY apps/api ./apps/api
# Prisma generate needs a datasource URL value only to load its config; nothing connects.
RUN npm run build -w @devlance/shared \
 && MIGRATION_DATABASE_URL=postgresql://build:build@localhost:5432/build npm run build -w @devlance/api \
 && npm prune --omit=dev --workspace @devlance/shared --workspace @devlance/api --include-workspace-root

FROM node:26-bookworm-slim AS runtime-base
ENV NODE_ENV=production
WORKDIR /app
# Run as the unprivileged `node` user that ships with the image.
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/packages/shared/package.json ./packages/shared/
COPY --from=build --chown=node:node /app/packages/shared/dist ./packages/shared/dist
COPY --from=build --chown=node:node /app/apps/api/package.json /app/apps/api/prisma7.config.ts ./apps/api/
COPY --from=build --chown=node:node /app/apps/api/prisma ./apps/api/prisma
COPY --from=build --chown=node:node /app/apps/api/dist ./apps/api/dist
WORKDIR /app/apps/api

FROM runtime-base AS api
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/server.js"]

# The worker stage is last so it is the default build target. Render builds this default image for
# both services; the API service overrides the command with `node dist/server.js`.
FROM runtime-base AS worker
# ClamAV runs inside the worker container (one service keeps hosting costs down; needs ~2 GB RAM).
USER root
RUN apt-get update \
 && apt-get install -y --no-install-recommends clamav-daemon clamav-freshclam ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && mkdir -p /run/clamav /var/lib/clamav \
 && chown -R node:node /run/clamav /var/lib/clamav /var/log/clamav \
 && printf 'TCPSocket 3310\nTCPAddr 127.0.0.1\nForeground false\nUser node\nDatabaseDirectory /var/lib/clamav\nLocalSocket /run/clamav/clamd.ctl\nMaxScanSize 200M\nMaxFileSize 60M\nStreamMaxLength 60M\nMaxRecursion 8\nMaxFiles 2000\nAlertExceedsMax yes\n' > /etc/clamav/clamd.conf \
 && sed -i 's/^DatabaseOwner .*/DatabaseOwner node/' /etc/clamav/freshclam.conf
COPY --chown=node:node infrastructure/docker/worker-entrypoint.sh /usr/local/bin/worker-entrypoint.sh
RUN chmod +x /usr/local/bin/worker-entrypoint.sh
USER node
ENV CLAMAV_HOST=127.0.0.1 CLAMAV_PORT=3310
CMD ["/usr/local/bin/worker-entrypoint.sh"]
