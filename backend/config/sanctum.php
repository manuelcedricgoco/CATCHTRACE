<?php

return [
    'stateful' => [],
    'guard' => [],
    'expiration' => (int) env('SANCTUM_EXPIRATION', 20160),
    'token_prefix' => 'ct_',
    'middleware' => [],
];
