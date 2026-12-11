<?php

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use MongoDB\Driver\Exception\ConnectionException;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        api: __DIR__.'/../routes/api.php',
        apiPrefix: 'api/v1',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        //
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        // the Flask API's {"error": ...} replies, so the website reads both services the same way
        $exceptions->render(fn (ConnectionException $e) => response()->json(
            ['error' => 'the database is not available, try again later'],
            Response::HTTP_SERVICE_UNAVAILABLE,
        ));
        $exceptions->render(fn (HttpExceptionInterface $e) => response()->json(
            ['error' => $e->getMessage() ?: Response::$statusTexts[$e->getStatusCode()]],
            $e->getStatusCode(),
            $e->getHeaders(),
        ));
        // anything else keeps Laravel's page with the stack trace while debugging
        $exceptions->render(fn (Throwable $e) => config('app.debug') ? null : response()->json(
            ['error' => 'the catalogue service failed'],
            Response::HTTP_INTERNAL_SERVER_ERROR,
        ));
    })->create();
