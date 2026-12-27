<?php

// Addresses of proxies in front of this server, separated by commas. Only these may say who the real
// visitor is. Empty means none, so nobody can escape the sign-in limit by sending a made-up address.
return ['proxies' => env('TRUSTED_PROXIES') ?: null];
