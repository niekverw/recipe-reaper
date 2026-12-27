FROM node:24-trixie-slim AS manifests
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
COPY packages/ingredient-categorizer/package.json packages/ingredient-categorizer/

# Compile the categorizer, the frontend and the backend
FROM manifests AS build
RUN npm ci
COPY packages/ packages/
COPY frontend/ frontend/
COPY backend/ backend/
# Contact address on the /privacy page; empty hides it (overrides frontend/.env.production)
ARG VITE_CONTACT_EMAIL=""
RUN npm run build -w ingredient-categorizer
RUN npm run build -w frontend
# tsc directly: the backend's `npm run build` ignores compile errors
WORKDIR /app/backend
RUN npx tsc \
 && npx tsc scripts/migrate.ts --target ES2020 --module commonjs --esModuleInterop --skipLibCheck --strict --types node

# Production dependencies only
FROM manifests AS deps
RUN npm ci --omit=dev -w backend

FROM node:24-trixie-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 python3-venv ca-certificates \
 && rm -rf /var/lib/apt/lists/*
COPY backend/requirements.txt /tmp/requirements.txt
RUN python3 -m venv /opt/venv \
 && /opt/venv/bin/pip install --no-cache-dir -r /tmp/requirements.txt \
 && rm /tmp/requirements.txt

ENV NODE_ENV=production SCRAPER_PYTHON=/opt/venv/bin/python
# Same layout as the repo: the backend finds ../frontend/dist, scraper.py and data/ from its own folder
WORKDIR /app
COPY --from=deps /app ./
COPY --from=build /app/packages/ingredient-categorizer/dist packages/ingredient-categorizer/dist
COPY --from=build /app/frontend/dist frontend/dist
COPY --from=build /app/backend/dist backend/dist
COPY --from=build /app/backend/scripts/*.js backend/scripts/
COPY backend/scraper.py backend/
COPY backend/migrations backend/migrations
COPY --chmod=755 docker/entrypoint.sh /usr/local/bin/entrypoint.sh
# Photos live in data/ (a volume); only that needs to be writable
RUN mkdir -p backend/data/uploads backend/data/comment-photos && chown -R node:node backend/data

WORKDIR /app/backend
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --start-interval=2s \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3001) + '/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
ENTRYPOINT ["entrypoint.sh"]
