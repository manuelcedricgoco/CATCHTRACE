<?php

namespace Tests;

use App\Enums\Role;
use App\Models\FishSpecies;
use App\Models\Location;
use App\Models\Operator;
use App\Models\StorageFacility;
use App\Models\User;
use App\Models\Vessel;
use App\Services\AccountService;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;

abstract class TestCase extends BaseTestCase
{
    protected const PASSWORD = 'correct-horse-42';

    protected function account(Role $role, array $extra = []): User
    {
        return app(AccountService::class)->create([
            'name' => $role->label(), 'email' => $role->value.'@test.local', 'password' => self::PASSWORD, 'role' => $role->value, ...$extra,
        ]);
    }

    /** Signs in with a real token, the way the app does. */
    protected function signIn(User|Role $who): User
    {
        $user = $who instanceof Role ? (User::where('role', $who)->first() ?? $this->account($who)) : $who;
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('test')->plainTextToken);

        return $user;
    }

    /** Forgets the previous user first, so every request is authenticated by its own token. */
    protected function api(string $method, string $path, array $data = []): TestResponse
    {
        $this->app['auth']->forgetGuards();

        return $this->json($method, "/api/v1/$path", $data);
    }

    protected function location(string $type, ?string $name = null): Location
    {
        return Location::create(['name' => $name ?? $type.'-'.Str::random(5), 'type' => $type, 'latitude' => 13.22, 'longitude' => 120.59]);
    }

    protected function facility(float $capacity = 1000, string $type = 'cold_room'): StorageFacility
    {
        return StorageFacility::create(['code' => Str::upper(Str::random(6)), 'name' => 'Store '.Str::random(4), 'location_id' => $this->location('storage')->id, 'storage_type' => $type, 'capacity_kg' => $capacity]);
    }

    protected function species(array $extra = []): FishSpecies
    {
        return FishSpecies::create(['common_name' => 'Fish '.Str::random(6), 'scientific_name' => 'Genus '.Str::lower(Str::random(10)), ...$extra]);
    }

    protected function batchInput(array $extra = []): array
    {
        $operator = Operator::create(['name' => 'Operator '.Str::random(4), 'operator_type' => 'individual']);

        return [
            'species_uuid' => $this->species()->uuid,
            'operator_uuid' => $operator->uuid,
            'vessel_uuid' => Vessel::create(['operator_id' => $operator->id, 'name' => 'Boat', 'vessel_type' => 'motorized'])->uuid,
            'caught_at' => now()->subHours(6)->toIso8601String(),
            'quantity_kg' => 100,
            'origin_location_uuid' => $this->location('catch_area')->uuid,
            'landing_location_uuid' => $this->location('landing_site')->uuid,
            'product_condition' => 'fresh_chilled',
            ...$extra,
        ];
    }

    /** A batch made through the API, moved as far as asked. */
    protected function batch(array $extra = [], ?StorageFacility $storedIn = null): array
    {
        $batch = $this->api('POST', 'catch_batches', $this->batchInput($extra))->assertCreated()->json();
        if ($storedIn !== null) {
            $this->move($batch, 'landing', $batch['origin_location_uuid'], $batch['landing_location_uuid'], $batch['quantity_kg'], 5)->assertCreated();
            $this->move($batch, 'storage', $batch['landing_location_uuid'], $storedIn->location->uuid, $batch['quantity_kg'], 4)->assertCreated();
        }

        return $batch;
    }

    protected function move(array $batch, string $type, string $from, string $to, float $kg, float $hoursAgo = 1, array $extra = []): TestResponse
    {
        return $this->api('POST', 'batch_movements', [
            'batch_uuid' => $batch['uuid'], 'type' => $type, 'source_location_uuid' => $from, 'destination_location_uuid' => $to,
            'quantity_kg' => $kg, 'moved_at' => now()->subMinutes((int) ($hoursAgo * 60))->toIso8601String(), ...$extra,
        ]);
    }
}
