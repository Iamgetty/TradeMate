# Runtime base is minimal Debian 12; its OpenSSL 3.0 line does not include the
# QUIC code affected by the two Debian 13 OpenSSL advisories.
FROM gcr.io/distroless/nodejs24-debian12:nonroot@sha256:14d42e2511532589a7c7e01a753667a74fcc96266e137e8125006b87b0c32d0a AS runtime-base

# Build against the same Debian 12 ABI as the runtime. The Node binary is copied
# into the distroless image so the runtime is exactly Node 24.22.3, not the
# older Node binary originally bundled in the Debian 12 distroless base.
FROM node:24.22.3-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS build
WORKDIR /workspace/apps/verification
RUN test "$(node --version)" = "v24.22.3"
COPY apps/verification/package.json apps/verification/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY apps/verification/tsconfig.json ./tsconfig.json
COPY apps/verification/src ./src
COPY apps/verification/scripts/evidence-parser-launcher.c ./evidence-parser-launcher.c
COPY apps/verification/scripts/merge-dpkg-status.mjs ./merge-dpkg-status.mjs
RUN npm run build \
  && apt-get update \
  && apt-get install -y --no-install-recommends gcc libc6-dev \
  && apt-get install -y --only-upgrade libssl3 \
  && openssl_version="$(dpkg-query -W -f='$${Version}' libssl3)" \
  && dpkg --compare-versions "$openssl_version" ge "3.0.22-1~deb12u2" \
  && mkdir -p /out /out/libssl3-files \
  && gcc -static -O2 -Wall -Wextra -Werror -o /out/evidence-parser-launcher ./evidence-parser-launcher.c \
  && chmod 0555 /out/evidence-parser-launcher \
  && dpkg-query -L libssl3 | while IFS= read -r package_file; do \
       if [ -f "$package_file" ] || [ -L "$package_file" ]; then \
         mkdir -p "/out/libssl3-files$(dirname "$package_file")"; \
         cp -a "$package_file" "/out/libssl3-files$package_file"; \
       fi; \
     done \
  && dpkg-query -s libssl3 > /out/libssl3.status \
  && rm -rf /var/lib/apt/lists/*
COPY --from=runtime-base /var/lib/dpkg/status /out/base-dpkg-status
RUN node ./merge-dpkg-status.mjs /out/base-dpkg-status /out/libssl3.status /out/merged-dpkg-status

# Install production dependencies in a disposable build stage; npm is not shipped.
FROM node:24.22.3-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS deps
WORKDIR /app/apps/verification
RUN test "$(node --version)" = "v24.22.3"
COPY apps/verification/package.json apps/verification/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
  && npm cache clean --force

# Runtime contains only Node, application files, production dependencies,
# patched libssl3 package files and the native parser rlimit launcher.
FROM runtime-base AS runtime
ENV NODE_ENV=production PORT=8080 HOST=0.0.0.0 NODE_OPTIONS=--max-old-space-size=256 METADUSK_PARSER_LAUNCHER=/app/evidence-parser-launcher
WORKDIR /app/apps/verification
COPY --from=build /out/libssl3-files/ /
COPY --from=build /out/merged-dpkg-status /var/lib/dpkg/status
COPY --from=build /var/lib/dpkg/info/libssl3.* /var/lib/dpkg/info/
COPY --from=build /usr/local/bin/node /nodejs/bin/node
COPY --from=deps /app/apps/verification/node_modules ./node_modules
COPY apps/verification/package.json ./package.json
COPY --from=build /workspace/apps/verification/dist ./dist
COPY --from=build /out/evidence-parser-launcher /app/evidence-parser-launcher
COPY packages/verification-cli/catalog/products.json /app/packages/verification-cli/catalog/products.json
USER 65532:65532
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 CMD ["/nodejs/bin/node", "-e", "fetch('http://127.0.0.1:8080/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["dist/server.js"]
