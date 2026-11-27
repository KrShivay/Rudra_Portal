FROM node:22-bookworm-slim
WORKDIR /repo
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY bff/package.json bff/tsconfig.json bff/tsconfig.build.json ./bff/
COPY packages/server-kit/package.json ./packages/server-kit/
RUN pnpm install --frozen-lockfile --filter @rd/bff...
COPY packages/server-kit/src ./packages/server-kit/src
COPY bff/src ./bff/src
COPY bff/scripts/sim-migrate.ts ./bff/scripts/sim-migrate.ts
COPY bff/drizzle-sim ./bff/drizzle-sim
COPY core-sandbox/start.mjs ./core-sandbox/start.mjs
RUN pnpm --filter @rd/bff build && touch bff/.env.simulator
CMD ["node", "core-sandbox/start.mjs"]
