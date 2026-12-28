# =============================================================================
# Local AI Control Center — Multi-stage Docker build
# =============================================================================

# --- Stage 1: Dependencies ---
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# --- Stage 2: Build ---
FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# --- Stage 3: Production ---
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

# Create non-root user
RUN addgroup -g 1001 -S nextjs && \
    adduser -S nextjs -u 1001

# Copy standalone build output
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public

# Copy example connections (seeded on first run by config.ts)
COPY --from=builder /app/data/connections.example.json ./data/connections.example.json

# Create non-root user and ensure the data directory is writable.
# NOTE: docker-compose bind-mounts ./data over /app/data, so the image-side
# chown does NOT apply — the mounted directory must be writable by uid 1001
# on the host (compose runs a small chown helper for this).
RUN mkdir -p /app/data && chown -R nextjs:nextjs /app/data

USER nextjs

EXPOSE 3000

CMD ["node", "server.js"]