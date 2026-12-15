FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/frontend/browser /usr/share/nginx/html
COPY docker-entrypoint.d/40-build-info.sh /docker-entrypoint.d/40-build-info.sh
RUN chmod +x /docker-entrypoint.d/40-build-info.sh
EXPOSE 4200
