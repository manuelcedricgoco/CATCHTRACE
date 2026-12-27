<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Lets the browser app sign in without JavaScript ever seeing the token.
 *
 * The token lives in an HttpOnly, SameSite=Strict cookie. It only counts when the request also
 * carries our own header, which another website cannot add without passing the CORS check.
 */
class AuthenticateWebCookie
{
    public function handle(Request $request, Closure $next): Response
    {
        $token = $request->cookies->get(config('services.web_session.cookie'));
        if ($token && ! $request->bearerToken() && $request->header('X-CatchTrace-Client') === 'web') {
            $request->headers->set('Authorization', 'Bearer '.$token);
        }

        return $next($request);
    }
}
