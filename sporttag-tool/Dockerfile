# syntax=docker/dockerfile:1
FROM node:24.23.0-alpine3.24 AS base
WORKDIR /app

# Apply the Alpine security fixes to both the build and runtime stages.
RUN apk add --no-cache \
    'busybox>=1.37.0-r32' \
    'busybox-binsh>=1.37.0-r32' \
    'ssl_client>=1.37.0-r32' \
    'libcrypto3>=3.5.10-r0' \
    'libssl3>=3.5.10-r0' \
    'zlib>=1.4-r0'

FROM base AS builder
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM base AS runner
ENV HOSTNAME=0.0.0.0
COPY --from=builder --chmod=u=rwX,go=rX /app/.next/standalone ./
COPY --from=builder --chmod=u=rwX,go=rX /app/.next/static ./.next/static
COPY --from=builder --chmod=u=rwX,go=rX /app/public ./public
RUN mkdir -p .next/cache && chown node:node .next/cache
USER node
EXPOSE 3000
CMD ["node", "server.js"]
