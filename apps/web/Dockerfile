FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.28.2 --activate
WORKDIR /app

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages/protocol/package.json packages/protocol/
COPY packages/database/package.json packages/database/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/

RUN pnpm install --frozen-lockfile

COPY packages/protocol/ packages/protocol/
COPY apps/web/ apps/web/

ARG NEXT_PUBLIC_API_URL=
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ARG API_PROXY_TARGET
ENV API_PROXY_TARGET=${API_PROXY_TARGET:-http://api:4000}

RUN pnpm --filter @studyos/protocol build \
  && pnpm --filter @studyos/web build

EXPOSE 3000
CMD ["pnpm", "--filter", "@studyos/web", "start"]
