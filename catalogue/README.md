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
whether it is running. While `ng serve` runs, the website passes `/api/v1/catalogue/...` on to it.

In Docker, `docker compose up --build -d` in the folder above starts it with the rest of Knight, on
the same port, and nginx passes it the same requests. The image serves Laravel with FrankenPHP.

`config/` holds only the settings this service changes. Laravel's own defaults cover the rest.

## Endpoint

`GET /api/v1/catalogue/names` lists every vendor and product name CISA uses, with the number of
vulnerabilities under each. The website's Find my software page matches programs against these
names.

```json
[
    { "vendor": "7-Zip", "product": "7-Zip", "flaws": 1 },
    { "vendor": "Accellion", "product": "FTA", "flaws": 4 }
]
```

The names are sorted as people read them, so `dotCMS` comes between `Docker` and
`DotNetNuke (DNN)`, and kept exactly as CISA spells them, stray spaces included. One MongoDB
`$group` builds the list.

Errors come back as the API sends them, `{"error": "..."}`. When MongoDB doesn't answer within 5
seconds the reply is a 503.

## Check it

With MongoDB running:

    vendor/bin/pint --test
    php artisan test

Pint checks the code style, and `vendor/bin/pint` fixes it. The tests use their own database,
`knight_catalogue_test`, and stop before touching any database whose name doesn't end in `_test`.
