# ビルド用の段階：Next.js をビルドする
FROM node:22-bookworm-slim AS build
RUN corepack enable
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter web...
COPY apps/web apps/web
# ビルド時に画面へ埋め込む値。同じドメインで配信するので相対パスにする
ARG NEXT_PUBLIC_API_URL=/api
ARG NEXT_PUBLIC_WS_URL=/
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL NEXT_PUBLIC_WS_URL=$NEXT_PUBLIC_WS_URL
RUN pnpm --filter web build
RUN pnpm --filter web deploy --prod /out

# 実行用の段階：動かすのに必要なものだけを入れる
FROM node:22-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /app/apps/web/.next ./.next
COPY --from=build /app/apps/web/package.json /app/apps/web/next.config.js ./
USER node
EXPOSE 3000
# pnpm 経由ではなく node で直接起動する（停止の合図 SIGTERM を node に届けるため）
CMD ["node", "node_modules/next/dist/bin/next", "start", "-p", "3000"]
