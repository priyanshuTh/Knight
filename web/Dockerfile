# build the site with Node, then serve the built files with nginx
FROM node:26-alpine AS build
WORKDIR /web

# packages first: Docker reuses this step while only the code changes
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npx ng build

FROM nginx:1.30-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /web/dist/web/browser /usr/share/nginx/html
