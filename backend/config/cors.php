<?php

return [
    'paths' => ['api/*'],
    'allowed_methods' => ['*'],
    'allowed_origins' => array_values(array_filter(array_map('trim', explode(',', (string) env('FRONTEND_URLS', 'http://localhost:8081'))))),
    'allowed_origins_patterns' => [],
    'allowed_headers' => ['Accept', 'Authorization', 'Content-Type', 'X-CatchTrace-Client', 'X-Device-Id'],
    'exposed_headers' => ['Content-Disposition'],
    'max_age' => 600,
    // The web app signs in with an HttpOnly cookie, so credentials are allowed for listed origins only.
    'supports_credentials' => true,
];
