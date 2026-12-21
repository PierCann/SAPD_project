# Immagine del backend NestJS + Socket.IO

# 1. Build: installa tutte le dipendenze e compila il TypeScript
FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
# I file JSON del catalogo (src/modules/game-engine/catalogo) vanno copiati
# in dist: dichiararli come "assets" in nest-cli.json
RUN npm run build

# 2. Esecuzione: solo le dipendenze di produzione e il codice compilato
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
USER node
EXPOSE 3000
# schema.sql si può rilanciare: crea solo ciò che manca. Se fallisce il server non parte.
CMD ["sh", "-c", "node dist/db/migrate.js && exec node dist/main.js"]
