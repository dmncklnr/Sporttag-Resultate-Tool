# syntax=docker/dockerfile:1
FROM node:24.23.0-alpine AS base
WORKDIR /app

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
