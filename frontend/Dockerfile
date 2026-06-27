# ---------------------------------------------------------------------------
# Frontend Dockerfile — StudySphere AI
# Vite dev server (development only).
# Production build (Vercel) does not use this Dockerfile.
# ---------------------------------------------------------------------------

FROM node:20-alpine AS base

WORKDIR /app

# Install dependencies first (better layer caching).
COPY package.json package-lock.json ./
RUN npm ci

COPY . .

EXPOSE 5173

CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]
