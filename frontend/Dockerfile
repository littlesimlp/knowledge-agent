# Build stage: Vite + TypeScript
FROM node:24-alpine AS build

WORKDIR /app

# Keep pnpm version aligned with local development
RUN npm install -g pnpm@10.30.3

COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm build

# Runtime stage: static files + reverse proxy
FROM nginx:1.27-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80