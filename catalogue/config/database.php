<?php

return [

    'default' => env('DB_CONNECTION', 'mongodb'),

    'connections' => [

        // the Flask API's database, which this service only reads
        'mongodb' => [
            'driver' => 'mongodb',
            'dsn' => env('MONGODB_URI', 'mongodb://127.0.0.1:27017'),
            'database' => env('MONGODB_DATABASE', 'knight'),
            'options' => [
                // 5s instead of 30s, as the API does
                'serverSelectionTimeoutMS' => 5000,
            ],
        ],

    ],

];
