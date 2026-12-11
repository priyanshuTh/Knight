<?php

use App\Http\Controllers\CatalogueNameController;
use Illuminate\Support\Facades\Route;

Route::get('/catalogue/names', [CatalogueNameController::class, 'index']);
