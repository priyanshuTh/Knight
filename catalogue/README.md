# Knight catalogue

A small Laravel service next to the Flask API. It reads the API's MongoDB, which only the API
writes to.

## Run it

It needs PHP 8.3 or later with the MongoDB extension 1.21, Composer, and the MongoDB the API uses.
Laravel Herd includes PHP and the extension.

    composer run setup
    php artisan serve

`composer run setup` installs the packages, copies `.env.example` to `.env` and makes the app key.
`MONGODB_URI` and `MONGODB_DATABASE` there point at the API's database, `knight` on
127.0.0.1:27017. The service answers at http://127.0.0.1:8000, and http://127.0.0.1:8000/up says
whether it is running.

`config/` holds only the settings this service changes. Laravel's own defaults cover the rest.
