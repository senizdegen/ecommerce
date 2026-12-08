# Builds a Vite frontend and serves the static bundle with nginx.
# VITE_* values are baked in at build time, so they must be browser-reachable URLs.
FROM node:20-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ARG VITE_API_AUTH
ARG VITE_API_USERS
ARG VITE_API_PRODUCTS
ARG VITE_API_INVENTORY
ARG VITE_API_CART
ARG VITE_API_ORDERS
ARG VITE_API_FEED
RUN npm run build

FROM nginx:1.27-alpine
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
