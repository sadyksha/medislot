# MediSlot Web — multi-stage build for the Vite SPA, served by nginx.
# Build context must be the repository root:
#   docker build -f apps/web/Dockerfile -t medislot-web .

FROM node:22-alpine AS build
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@11.15.1 --activate
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/web/package.json apps/web/
COPY apps/api/package.json apps/api/

RUN pnpm install --frozen-lockfile --filter @medislot/web...

COPY packages/shared packages/shared
COPY apps/web apps/web

RUN pnpm --filter @medislot/shared build \
  && pnpm --filter @medislot/web build

FROM nginx:1.27-alpine AS runner
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
