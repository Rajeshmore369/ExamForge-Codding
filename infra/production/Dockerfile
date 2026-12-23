# Images for production. Build them from the repository root:
#   docker build -f infra/production/Dockerfile --target api .
FROM node:22-slim AS base
WORKDIR /app
RUN npm install --global pnpm@10.15.0
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/shared/package.json packages/shared/

FROM base AS api
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile --filter @platform/api...
COPY packages/shared packages/shared
COPY apps/api apps/api
WORKDIR /app/apps/api
ENV NODE_ENV=production
USER node
CMD ["node", "--import", "tsx", "src/server.ts"]

FROM base AS web
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter @platform/web...
COPY packages/shared packages/shared
COPY apps/web apps/web
WORKDIR /app/apps/web
# The address is built into the pages that the browser downloads, so a new domain needs a new build.
ARG SITE_DOMAIN
ENV NEXT_PUBLIC_API_URL=https://${SITE_DOMAIN}/api/v1 NEXT_TELEMETRY_DISABLED=1
RUN test -n "$SITE_DOMAIN" && pnpm build && chown -R node:node .next
ENV NODE_ENV=production
USER node
CMD ["node", "node_modules/next/dist/bin/next", "start", "--port", "3000"]

# The face detector is compressed here once. Compressing it for each of hundreds of candidates would keep the server busy.
FROM caddy:2-alpine AS proxy
COPY --from=web /app/apps/web/public/mediapipe /srv/mediapipe
RUN gzip -k -9 /srv/mediapipe/*
COPY infra/production/app/Caddyfile /etc/caddy/Caddyfile

# Runs as root because it controls Docker on its host. That is why the runner has a server of its own.
FROM base AS runner
COPY --from=docker:29-cli /usr/local/bin/docker /usr/local/bin/docker
COPY apps/runner/package.json apps/runner/
RUN pnpm install --frozen-lockfile --filter @platform/runner...
COPY apps/runner apps/runner
WORKDIR /app/apps/runner
ENV NODE_ENV=production
CMD ["node", "--import", "tsx", "src/server.ts"]
