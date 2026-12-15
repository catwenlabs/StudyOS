FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.28.2 --activate
WORKDIR /app

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages/protocol/package.json packages/protocol/
COPY packages/database/package.json packages/database/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/

RUN pnpm install --frozen-lockfile

COPY packages/ packages/
COPY apps/api/ apps/api/

RUN pnpm --filter @studyos/protocol build \
  && pnpm --filter @studyos/database build \
  && pnpm --filter @studyos/api build

EXPOSE 4000
CMD ["sh", "-c", "pnpm --filter @studyos/database exec prisma db push --skip-generate && exec node apps/api/dist/main.js"]
