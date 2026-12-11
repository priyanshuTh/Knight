<?php

return [

    'disks' => [

        // the service keeps no files, so Laravel's route that serves them stays off
        'local' => [
            'driver' => 'local',
            'root' => storage_path('app/private'),
            'serve' => false,
            'throw' => false,
            'report' => false,
        ],

    ],

];
