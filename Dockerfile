# Stage 1: Build React + Vite frontend
FROM node:22-alpine AS client-builder
WORKDIR /app/client
COPY client/package*.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

# Stage 2: Production Node.js + Express runtime
FROM node:22-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8080

# Install server production dependencies only
COPY server/package*.json ./server/
RUN npm ci --omit=dev --prefix server

# Copy backend source and built frontend assets
COPY server/src ./server/src
COPY --from=client-builder /app/client/dist ./client/dist

# Run as non-root user for Cloud Run security best practices
USER node

EXPOSE 8080
CMD ["node", "server/src/index.js"]
