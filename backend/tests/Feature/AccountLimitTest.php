<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\User;
use Illuminate\Database\QueryException;
use Tests\Support\UsesTestDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;
use Laravel\Sanctum\PersonalAccessToken;

class AccountLimitTest extends TestCase
{
    use UsesTestDatabase;

    private function input(string $email, string $role = 'operator'): array
    {
        return ['name' => 'New person', 'email' => $email, 'password' => self::PASSWORD, 'role' => $role];
    }

    public function test_first_run_setup_creates_one_administrator_and_then_closes(): void
    {
        $this->api('GET', 'auth/status')->assertJson(['setup_required' => true]);
        $this->api('POST', 'auth/setup', ['name' => 'First', 'email' => 'first@test.local', 'password' => self::PASSWORD])->assertCreated()->assertJsonPath('user.role', 'administrator');
        $id = $this->api('GET', 'auth/status')->assertJson(['setup_required' => false])->json('installation_id');
        $this->assertSame($id, $this->api('GET', 'auth/status')->json('installation_id'));
        $this->api('POST', 'auth/setup', ['name' => 'Second', 'email' => 'second@test.local', 'password' => self::PASSWORD])->assertForbidden();
        $this->assertSame(1, User::count());
    }

    public function test_restoring_a_backup_makes_every_device_start_over(): void
    {
        $this->signIn(Role::Administrator);
        $token = User::first()->createToken('phone')->plainTextToken;
        $id = $this->api('GET', 'auth/status')->json('installation_id');

        $this->artisan('catchtrace:after-restore')->assertSuccessful();

        $this->assertNotSame($id, $this->api('GET', 'auth/status')->json('installation_id'));
        $this->assertNull(PersonalAccessToken::findToken($token));
        $this->assertDatabaseHas('audit_logs', ['action' => 'database_restored']);
    }

    public function test_a_fourth_account_is_refused_even_when_one_is_deactivated(): void
    {
        $this->signIn(Role::Administrator);
        $this->api('POST', 'accounts', $this->input('two@test.local'))->assertCreated();
        $third = $this->api('POST', 'accounts', $this->input('three@test.local', 'field_inspector'))->assertCreated()->json();
        $this->api('PUT', "accounts/{$third['uuid']}/active", ['is_active' => false])->assertOk();
        $this->api('POST', 'accounts', $this->input('four@test.local'))->assertStatus(409)->assertJsonPath('code', 'account_limit_reached');
        $this->assertSame(3, User::count());
    }

    public function test_the_database_itself_refuses_a_fourth_account(): void
    {
        foreach (Role::cases() as $role) {
            $this->account($role);
        }
        foreach ([4, 3] as $slot) {
            try {
                DB::table('users')->insert(['uuid' => fake()->uuid(), 'name' => 'x', 'email' => "raw$slot@test.local", 'password' => 'x', 'role' => 'operator', 'account_slot' => $slot]);
                $this->fail("Slot $slot was accepted.");
            } catch (QueryException) {
                $this->assertSame(3, User::count());
            }
        }
    }

    public function test_only_administrators_manage_accounts(): void
    {
        foreach ([Role::Operator, Role::Inspector] as $role) {
            $this->signIn($role);
            $this->api('GET', 'accounts')->assertForbidden();
            $this->api('POST', 'accounts', $this->input('x@test.local'))->assertForbidden();
            $this->api('GET', 'settings')->assertForbidden();
            $this->api('GET', 'audit-logs')->assertForbidden();
        }
    }

    public function test_the_last_administrator_cannot_be_removed(): void
    {
        $admin = $this->signIn(Role::Administrator);
        $this->api('PUT', "accounts/{$admin->uuid}/active", ['is_active' => false])->assertUnprocessable()->assertJsonPath('code', 'own_account');
        $this->api('PATCH', "accounts/{$admin->uuid}", ['role' => 'operator'])->assertUnprocessable()->assertJsonPath('code', 'last_administrator');
    }
}
