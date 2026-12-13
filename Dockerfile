FROM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .
RUN npm run build

FROM node:22-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production
ENV SMART_NUTRITION_SERVE_STATIC=true
ENV SMART_NUTRITION_STATIC_DIR=/app/dist

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

COPY server ./server
COPY contracts ./contracts
COPY --from=build /app/dist ./dist

EXPOSE 8787

CMD ["node", "server/index.mjs"]
