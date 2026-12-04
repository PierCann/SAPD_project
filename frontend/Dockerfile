# Immagine del container nginx: compila la SPA React e la serve come file statici.
# Le regole di proxy verso il backend sono in nginx/nginx.conf (montato dal compose).

# 1. Build della SPA con Vite
FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# 2. nginx con i file compilati
FROM nginx:stable-alpine
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
