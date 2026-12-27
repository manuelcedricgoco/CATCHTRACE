<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\CatchBatch;
use Tests\Support\UsesTestDatabase;
use Tests\TestCase;

class CatchBatchTest extends TestCase
{
    use UsesTestDatabase;

    public function test_registration_stores_the_batch_and_its_opening_movement(): void
    {
        $operator = $this->signIn(Role::Operator);
        $batch = $this->batch(['quantity_kg' => 125.5]);

        $this->assertMatchesRegularExpression('/^MBO-\d{6}-[0-9A-Z]{5}$/', $batch['batch_code']);
        $this->assertSame('registered', $batch['status']);
        $this->assertSame($operator->uuid, $batch['created_by_uuid']);
        $trace = $this->api('GET', "catch_batches/{$batch['uuid']}/trace")->assertOk()->json();
        $this->assertSame('registration', $trace['movements'][0]['type']);
        $this->assertEquals([['state' => 'on_hand', 'quantity_kg' => 125.5]], array_map(fn ($p) => ['state' => $p['state'], 'quantity_kg' => $p['quantity_kg']], $trace['positions']));
        $this->assertDatabaseHas('audit_logs', ['action' => 'created', 'entity' => 'catch_batches', 'record_uuid' => $batch['uuid'], 'user_id' => $operator->id]);
    }

    public function test_invalid_registrations_are_refused(): void
    {
        $this->signIn(Role::Operator);
        $cases = [
            'quantity_kg' => [0, -5, 'abc', 1.23456, null], 'caught_at' => [now()->addDay()->toIso8601String(), 'yesterday-ish', null],
            'species_uuid' => [null, fake()->uuid()], 'product_condition' => ['warm'], 'operator_uuid' => [fake()->uuid()],
        ];
        foreach ($cases as $field => $values) {
            foreach ($values as $value) {
                $this->api('POST', 'catch_batches', $this->batchInput([$field => $value]))->assertUnprocessable()->assertJsonValidationErrors($field);
            }
        }
        $this->api('POST', 'catch_batches', $this->batchInput(['origin_location_uuid' => $this->location('landing_site')->uuid]))->assertJsonValidationErrors('origin_location_uuid');
        $this->assertSame(0, CatchBatch::count());
    }

    public function test_a_vessel_of_another_operator_is_refused(): void
    {
        $this->signIn(Role::Operator);
        $other = $this->batchInput();
        $this->api('POST', 'catch_batches', $this->batchInput(['vessel_uuid' => $other['vessel_uuid']]))->assertJsonValidationErrors('vessel_uuid');
    }

    public function test_duplicates_are_prevented(): void
    {
        $this->signIn(Role::Operator);
        $input = $this->batchInput(['batch_code' => 'MBO-261227-AAAAA', 'uuid' => fake()->uuid()]);
        $this->api('POST', 'catch_batches', $input)->assertCreated();
        $this->api('POST', 'catch_batches', $input)->assertJsonValidationErrors(['batch_code', 'uuid']);

        $again = [...$input, 'batch_code' => 'MBO-261227-BBBBB', 'uuid' => fake()->uuid()];
        $this->api('POST', 'catch_batches', $again)->assertUnprocessable()->assertJsonPath('code', 'possible_duplicate')->assertJsonPath('details.batch_code', 'MBO-261227-AAAAA');
        $this->api('POST', 'catch_batches', [...$again, 'confirm_duplicate' => true])->assertCreated();
        $this->assertSame(2, CatchBatch::count());
    }

    public function test_quantity_is_locked_once_the_batch_has_moved(): void
    {
        $this->signIn(Role::Operator);
        $batch = $this->batch();
        $this->api('PATCH', "catch_batches/{$batch['uuid']}", ['quantity_kg' => 80])->assertOk()->assertJsonPath('quantity_kg', 80)->assertJsonPath('version', 2);
        $this->assertEquals(80, $this->api('GET', "catch_batches/{$batch['uuid']}/trace")->json('positions.0.quantity_kg'));

        $this->move($batch, 'landing', $batch['origin_location_uuid'], $batch['landing_location_uuid'], 80)->assertCreated();
        $this->api('PATCH', "catch_batches/{$batch['uuid']}", ['quantity_kg' => 500])->assertUnprocessable()->assertJsonPath('code', 'batch_locked');
        $this->api('PATCH', "catch_batches/{$batch['uuid']}", ['remarks' => 'Checked'])->assertOk()->assertJsonPath('remarks', 'Checked');
    }

    public function test_field_inspectors_cannot_register_or_edit_batches(): void
    {
        $this->signIn(Role::Operator);
        $batch = $this->batch();
        $this->signIn(Role::Inspector);
        $this->api('POST', 'catch_batches', $this->batchInput())->assertForbidden();
        $this->api('PATCH', "catch_batches/{$batch['uuid']}", ['remarks' => 'x'])->assertForbidden();
        $this->api('GET', "catch_batches/{$batch['uuid']}")->assertOk();
        $this->assertNull($this->api('GET', "operators/{$batch['operator_uuid']}")->json('contact_number'));
    }

    public function test_unknown_and_malformed_codes_are_handled(): void
    {
        $this->signIn(Role::Inspector);
        $this->api('GET', 'catch_batches/'.fake()->uuid().'/trace')->assertNotFound();
        $this->api('GET', 'catch_batches/not-a-uuid/trace')->assertNotFound();
        $this->api('GET', 'users')->assertNotFound();
    }

    public function test_guests_reach_nothing(): void
    {
        foreach (['catch_batches', 'operators', 'sync/pull?cursor=0&device_id=x', 'reports', 'settings', 'accounts'] as $path) {
            $this->api('GET', $path)->assertUnauthorized();
        }
    }
}
