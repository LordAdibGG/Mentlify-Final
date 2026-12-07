<?php

use App\Http\Middleware\SecurityHeaders;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->trustProxies(at: env('TRUSTED_PROXIES', '127.0.0.1'));
        $middleware->trustHosts(at: function (): array {
            $hosts = array_filter(array_map('trim', array_merge(
                [(string) parse_url((string) config('app.url'), PHP_URL_HOST)],
                explode(',', (string) env('TRUSTED_HOSTS', '')),
                app()->isProduction() ? [] : ['localhost', '127.0.0.1']
            )));

            return array_values(array_unique(array_map(
                static fn (string $host): string => '^'.preg_quote($host, '#').'$',
                $hosts
            )));
        }, subdomains: false);
        $middleware->throttleApi();
        $middleware->append(SecurityHeaders::class);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
