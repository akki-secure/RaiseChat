# ビルド用の段階：TypeScript を JavaScript に変換する
FROM node:22-bookworm-slim AS build
RUN corepack enable
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/server/package.json apps/server/
RUN pnpm install --frozen-lockfile --filter server...
COPY apps/server/tsconfig.json apps/server/
COPY apps/server/src apps/server/src
RUN pnpm --filter server build
RUN pnpm --filter server deploy --prod /out

# 実行用の段階：動かすのに必要なものだけを入れる
FROM node:22-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /app/apps/server/dist ./dist
COPY --from=build /app/apps/server/package.json ./
USER node
EXPOSE 4000
# pnpm 経由ではなく node で直接起動する（停止の合図 SIGTERM を node に届けるため）
CMD ["node", "dist/index.js"]
