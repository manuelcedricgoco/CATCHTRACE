<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\AuditLog;
use App\Models\User;
use Tests\Support\UsesTestDatabase;
use Tests\TestCase;

class AuthenticationTest extends TestCase
{
    use UsesTestDatabase;

    public function test_valid_login_returns_a_working_token(): void
    {
        $user = $this->account(Role::Operator);
        $token = $this->api('POST', 'auth/login', ['email' => $user->email, 'password' => self::PASSWORD])->assertOk()->assertJsonPath('user.role', 'operator')->json('token');

        $this->withToken($token)->api('GET', 'auth/me')->assertOk()->assertJsonPath('email', $user->email)->assertJsonMissingPath('password');
        $this->assertStringStartsWith('$2y$', $user->fresh()->password);
    }

    public function test_invalid_login_gives_the_same_answer_for_wrong_password_and_unknown_email(): void
    {
        $user = $this->account(Role::Operator);
        $wrong = $this->api('POST', 'auth/login', ['email' => $user->email, 'password' => 'nope'])->assertUnprocessable()->json();
        $unknown = $this->api('POST', 'auth/login', ['email' => 'nobody@test.local', 'password' => 'nope'])->assertUnprocessable()->json();
        $this->assertSame($wrong, $unknown);
        $this->assertDatabaseHas('audit_logs', ['action' => 'login_failed', 'user_id' => $user->id]);
    }

    public function test_login_is_rate_limited(): void
    {
        foreach (range(1, 5) as $_) {
            $this->api('POST', 'auth/login', ['email' => 'a@test.local', 'password' => 'x'])->assertUnprocessable();
        }
        $this->api('POST', 'auth/login', ['email' => 'a@test.local', 'password' => 'x'])->assertTooManyRequests();
    }

    public function test_browser_login_uses_an_http_only_cookie_and_never_returns_the_token(): void
    {
        $user = $this->account(Role::Operator);
        $response = $this->withHeader('X-CatchTrace-Client', 'web')->api('POST', 'auth/login', ['email' => $user->email, 'password' => self::PASSWORD])->assertOk()->assertJsonMissingPath('token');
        $cookie = $response->getCookie('catchtrace_session', false);
        $this->assertTrue($cookie->isHttpOnly());
        $this->assertSame('strict', $cookie->getSameSite());

        $this->withUnencryptedCookie('catchtrace_session', $cookie->getValue());
        $this->withCredentials()->api('GET', 'auth/me')->assertOk();
        // Another website can make the browser send the cookie, but cannot add our header.
        $this->app['auth']->forgetGuards();
        $this->flushHeaders()->withCredentials()->api('GET', 'auth/me')->assertUnauthorized();
    }

    public function test_only_a_trusted_proxy_can_name_the_visitor(): void
    {
        $seen = function (): string {
            $this->withHeader('X-Forwarded-For', '203.0.113.7')->api('POST', 'auth/login', ['email' => 'nobody@test.local', 'password' => 'nope'])->assertUnprocessable();

            return AuditLog::latest('id')->value('ip_address');
        };
        $this->assertSame('127.0.0.1', $seen());

        config(['trustedproxy.proxies' => '127.0.0.1']);
        $this->assertSame('203.0.113.7', $seen());
    }

    public function test_logout_revokes_the_token(): void
    {
        $user = $this->account(Role::Operator);
        $token = $user->createToken('t')->plainTextToken;
        $this->withToken($token)->api('POST', 'auth/logout')->assertOk();
        $this->app['auth']->forgetGuards();
        $this->withToken($token)->api('GET', 'auth/me')->assertUnauthorized();
    }

    public function test_deactivated_account_is_locked_out_and_its_records_stay(): void
    {
        $this->signIn(Role::Operator);
        $batch = $this->batch();
        $operator = User::where('role', 'operator')->first();
        $token = $operator->createToken('phone')->plainTextToken;

        $this->signIn(Role::Administrator);
        $this->api('PUT', "accounts/{$operator->uuid}/active", ['is_active' => false])->assertOk()->assertJsonPath('is_active', false);
        $this->api('GET', "catch_batches/{$batch['uuid']}")->assertOk()->assertJsonPath('created_by_uuid', $operator->uuid);

        $this->app['auth']->forgetGuards();
        $this->withToken($token)->api('GET', 'auth/me')->assertUnauthorized();
        $this->api('POST', 'auth/login', ['email' => $operator->email, 'password' => self::PASSWORD])->assertForbidden()->assertJsonPath('code', 'account_inactive');
    }

    public function test_changing_the_password_signs_out_other_devices(): void
    {
        $user = $this->account(Role::Operator);
        $other = $user->createToken('other')->plainTextToken;
        $this->signIn($user);
        $this->api('PUT', 'auth/password', ['current_password' => 'wrong', 'password' => 'another-pass-77'])->assertUnprocessable();
        $this->api('PUT', 'auth/password', ['current_password' => self::PASSWORD, 'password' => 'another-pass-77'])->assertOk();
        $this->api('GET', 'auth/me')->assertOk();
        $this->app['auth']->forgetGuards();
        $this->withToken($other)->api('GET', 'auth/me')->assertUnauthorized();
    }
}
