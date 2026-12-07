# MediSlot API — multi-stage build for the NestJS app in the pnpm monorepo.
# Build context must be the repository root:
#   docker build -f apps/api/Dockerfile -t medislot-api .

FROM node:22-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@11.15.1 --activate
WORKDIR /app

FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
# Web package.json is listed in the workspace; include it so the lockfile resolves.
COPY apps/web/package.json apps/web/

RUN pnpm install --frozen-lockfile --filter @medislot/api...

COPY packages/shared packages/shared
COPY apps/api apps/api

RUN pnpm --filter @medislot/shared build \
  && pnpm --filter @medislot/api build \
  && pnpm --filter @medislot/api deploy --prod --legacy /prod/api \
  && cp -R apps/api/dist /prod/api/dist

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

RUN addgroup -S medislot && adduser -S medislot -G medislot

COPY --from=build /prod/api ./
COPY apps/api/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh \
  && chown -R medislot:medislot /app

USER medislot
EXPOSE 3001

ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "dist/main.js"]
