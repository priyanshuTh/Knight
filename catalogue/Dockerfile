# catalogue image: FrankenPHP serves Laravel itself, so there's no separate web server
FROM dunglas/frankenphp:1-php8.5-alpine

# mongodb/mongodb 1.x needs the 1.21 extension, not 2.x
RUN install-php-extensions mongodb-1.21.16

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer
WORKDIR /app

# packages first: Docker reuses this step while only the code changes
COPY composer.json composer.lock ./
RUN composer install --no-dev --no-scripts --no-autoloader --no-interaction --no-progress

COPY . .
RUN composer dump-autoload --optimize --no-dev \
    && php artisan package:discover

# an ordinary user, as in the API's image. Caddy keeps its own files in /data and /config
RUN adduser -D -u 1000 knight \
    && chown -R knight:knight storage bootstrap/cache /data/caddy /config/caddy
USER knight

EXPOSE 8000

# docker ps shows "healthy" once Laravel answers
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
    CMD wget -qO /dev/null http://127.0.0.1:8000/up || exit 1

CMD ["frankenphp", "php-server", "--listen", ":8000", "--root", "public/"]
