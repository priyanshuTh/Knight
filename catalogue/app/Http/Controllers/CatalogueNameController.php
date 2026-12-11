<?php

namespace App\Http\Controllers;

use App\Models\Vulnerability;
use Illuminate\Http\JsonResponse;

class CatalogueNameController extends Controller
{
    public function index(): JsonResponse
    {
        return response()->json(Vulnerability::names());
    }
}
