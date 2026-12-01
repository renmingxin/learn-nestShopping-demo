# 依赖层复制清单和锁文件，业务代码变更可以沿用同一份安装缓存。
FROM node:24.22.3-bookworm-slim AS dependencies
ENV PNPM_CONFIG_STORE_DIR=/pnpm/store
WORKDIR /app
# Prisma 迁移引擎用系统 OpenSSL。证书用于安装依赖和下载引擎。
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/* \
    && npm install --global pnpm@12.23.0

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json
COPY packages/contracts/package.json ./packages/contracts/package.json
RUN --mount=type=cache,target=/pnpm/store pnpm install --frozen-lockfile

# API 镜像保留迁移 CLI，启动顺序为迁移、种子数据、HTTP 服务。
FROM dependencies AS api
COPY apps/api ./apps/api
COPY packages/contracts ./packages/contracts
RUN pnpm --filter @shop/api db:generate && pnpm --filter @shop/api build
ENV NODE_ENV=production
USER node
WORKDIR /app/apps/api
EXPOSE 3000
CMD ["sh", "-c", "pnpm db:migrate && node dist/database/seed.js && exec node dist/main.js"]

# Vite 的构建过程只在构建阶段运行。Caddy 镜像只带网页产物和代理配置。
FROM dependencies AS web-build
COPY apps/web ./apps/web
COPY packages/contracts ./packages/contracts
RUN pnpm --filter @shop/web build

FROM caddy:2.11.7-alpine AS web
COPY --from=web-build /app/apps/web/dist /srv
COPY docker/Caddyfile /etc/caddy/Caddyfile
EXPOSE 8080
