FROM node:26.15.0-bookworm-slim@sha256:4a5807762790d6e489c993634938788d597859e636be4c5219f4f3690119ba2f AS tooling
WORKDIR /work
COPY package.json pnpm*.yaml ./
COPY apps/web/package.json apps/web/
RUN npm install -g pnpm@12.23.0 && pnpm install --frozen-lockfile
COPY apps/web apps/web
RUN mkdir /erasures
WORKDIR /work/apps/web
FROM tooling AS migrate
CMD ["node","src/server/migrate.ts"]
FROM tooling AS build
COPY --from=oven/bun:1.5.0@sha256:01967713f1169462f5d7a800801b3371a1061262bb44b9425a9049cee5d8eed8 /usr/local/bin/bun /usr/local/bin/bun
RUN pnpm build
FROM oven/bun:1.5.0@sha256:01967713f1169462f5d7a800801b3371a1061262bb44b9425a9049cee5d8eed8 AS runtime
WORKDIR /work/apps/web
COPY --from=build /work/node_modules /work/node_modules
COPY --from=build /work/apps/web/node_modules node_modules
COPY --from=build /work/apps/web/.output .output
COPY apps/web/src/server src/server
COPY apps/web/package.json .
RUN mkdir /erasures && chown bun:bun /erasures
USER bun
CMD ["sh","-c","bun src/server/preflight.ts && exec bun run ./.output/server/index.mjs"]
