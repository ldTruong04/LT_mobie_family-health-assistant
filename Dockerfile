FROM node:22-alpine AS builder

WORKDIR /app/backend

COPY backend/package*.json ./
RUN npm install

COPY backend/ ./
RUN npm run build

FROM node:22-alpine AS runner

WORKDIR /app/backend

ENV NODE_ENV=production
ENV PORT=5001

COPY backend/package*.json ./
RUN npm install --omit=dev

COPY --from=builder /app/backend/dist ./dist
COPY --from=builder /app/backend/public ./public

EXPOSE 5001

CMD ["node", "dist/server.js"]
