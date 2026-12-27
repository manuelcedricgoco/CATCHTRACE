<?php

namespace App\Http\Controllers\Api;

use App\Enums\Role;
use App\Http\Controllers\Controller;
use App\Http\Requests\AccountRequest;
use App\Http\Requests\LoginRequest;
use App\Http\Resources\AccountResource;
use App\Models\User;
use App\Services\AccountService;
use App\Services\AuditService;
use App\Services\SettingsService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Cookie;

class AuthController extends Controller
{
    public function status(SettingsService $settings): JsonResponse
    {
        return response()->json(['setup_required' => ! User::query()->exists(), 'installation_id' => $settings->installationId()]);
    }

    /** Creates the first Administrator. Closed for good once any account exists. */
    public function setup(AccountRequest $request, AccountService $accounts): JsonResponse
    {
        $user = $accounts->create([...$request->validated(), 'role' => Role::Administrator->value], onlyIfFirst: true);

        return $this->startSession($request, $user, 201);
    }

    public function login(LoginRequest $request): JsonResponse
    {
        $user = User::where('email', Str::lower($request->validated('email')))->first();
        // Hash even when the email is unknown, so response time does not reveal which emails exist.
        $valid = Hash::check($request->validated('password'), $user?->password ?? '$2y$12$usesomesillystringfore7hnbRJHxXVLeakoG8K30oukPsA.ztMG');

        if ($user === null || ! $valid) {
            AuditService::write('login_failed', 'Failed sign-in attempt', 'users', $user?->uuid, userId: $user?->id);
            throw ValidationException::withMessages(['email' => 'The email or password is incorrect.']);
        }
        if (! $user->is_active) {
            return response()->json(['message' => 'This account is deactivated. Contact the administrator.', 'code' => 'account_inactive'], 403);
        }

        return $this->startSession($request, $user);
    }

    public function me(Request $request): AccountResource
    {
        return new AccountResource($request->user());
    }

    public function logout(Request $request): JsonResponse
    {
        $request->user()->currentAccessToken()->delete();
        AuditService::write('logout', "{$request->user()->name} signed out", 'users', $request->user()->uuid);

        return response()->json(['message' => 'Signed out.'])->withCookie($this->cookie(null));
    }

    public function changePassword(Request $request, AccountService $accounts): JsonResponse
    {
        $data = $request->validate([
            'current_password' => ['required', 'string'],
            'password' => ['required', 'string', 'max:200', 'different:current_password', AccountRequest::passwordRule()],
        ]);
        if (! Hash::check($data['current_password'], $request->user()->password)) {
            throw ValidationException::withMessages(['current_password' => 'The current password is incorrect.']);
        }
        $accounts->update($request->user(), ['password' => $data['password']]);

        return response()->json(['message' => 'Password changed. Other devices were signed out.']);
    }

    private function startSession(Request $request, User $user, int $status = 200): JsonResponse
    {
        $user->update(['last_login_at' => now()]);
        $token = $user->createToken(Str::limit($request->input('device_name') ?: 'Unknown device', 120, ''))->plainTextToken;
        AuditService::write('login', "{$user->name} signed in", 'users', $user->uuid, userId: $user->id);
        $body = ['user' => (new AccountResource($user))->resolve($request)];

        // Browsers get the token only as an HttpOnly cookie. The mobile app keeps it in the keystore.
        return $request->header('X-CatchTrace-Client') === 'web'
            ? response()->json($body, $status)->withCookie($this->cookie($token))
            : response()->json([...$body, 'token' => $token], $status);
    }

    private function cookie(?string $token): Cookie
    {
        return new Cookie(
            name: config('services.web_session.cookie'), value: $token ?? '',
            expire: $token === null ? 1 : now()->addMinutes(config('sanctum.expiration')),
            path: '/api', secure: config('services.web_session.secure'), httpOnly: true, sameSite: Cookie::SAMESITE_STRICT,
        );
    }
}
