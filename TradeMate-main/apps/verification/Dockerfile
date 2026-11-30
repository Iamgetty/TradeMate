# Build TypeScript and a tiny, purpose-built parser resource-limit launcher.
FROM node:24.22.3-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS build
WORKDIR /workspace/apps/verification
RUN test "$(node --version)" = "v24.22.3"
COPY apps/verification/package.json apps/verification/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY apps/verification/tsconfig.json ./tsconfig.json
COPY apps/verification/src ./src
COPY apps/verification/scripts/evidence-parser-launcher.c ./evidence-parser-launcher.c
RUN npm run build \
  && apt-get update \
  && apt-get install -y --no-install-recommends gcc libc6-dev \
  && mkdir -p /out \
  && gcc -static -O2 -Wall -Wextra -Werror -o /out/evidence-parser-launcher ./evidence-parser-launcher.c \
  && chmod 0555 /out/evidence-parser-launcher \
  && rm -rf /var/lib/apt/lists/*

# Install production dependencies in a disposable build stage; npm is not shipped.
FROM node:24.22.3-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS deps
WORKDIR /app/apps/verification
RUN test "$(node --version)" = "v24.22.3"
COPY apps/verification/package.json apps/verification/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
  && npm cache clean --force

# Runtime contains only Node, app code, production dependencies and the rlimit launcher.
FROM gcr.io/distroless/nodejs24-debian12:nonroot@sha256:14d42e2511532589a7c7e01a753667a74fcc96266e137e8125006b87b0c32d0a AS runtime
ENV NODE_ENV=production PORT=8080 HOST=0.0.0.0 NODE_OPTIONS=--max-old-space-size=256 METADUSK_PARSER_LAUNCHER=/app/evidence-parser-launcher
WORKDIR /app/apps/verification
COPY --from=deps /app/apps/verification/node_modules ./node_modules
COPY apps/verification/package.json ./package.json
COPY --from=build /workspace/apps/verification/dist ./dist
COPY --from=build /usr/local/bin/node /nodejs/bin/node
COPY --from=build /out/evidence-parser-launcher /app/evidence-parser-launcher
COPY packages/verification-cli/catalog/products.json /app/packages/verification-cli/catalog/products.json
USER 65532:65532
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 CMD ["/nodejs/bin/node", "-e", "fetch('http://127.0.0.1:8080/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["dist/server.js"]
