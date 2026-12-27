<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\CatchBatch;
use App\Services\StockService;
use Tests\Support\UsesTestDatabase;
use Tests\TestCase;

class MovementTest extends TestCase
{
    use UsesTestDatabase;

    private function batchStatus(array $batch): string
    {
        return CatchBatch::where('uuid', $batch['uuid'])->value('status');
    }

    private function onHand(array $batch, int $locationId): float
    {
        return app(StockService::class)->onHand(CatchBatch::where('uuid', $batch['uuid'])->value('id'), $locationId);
    }

    public function test_partial_transfer_keeps_the_remaining_quantity_correct(): void
    {
        $this->signIn(Role::Operator);
        [$a, $b] = [$this->facility(), $this->facility()];
        $batch = $this->batch(['quantity_kg' => 100.3], $a);
        $this->assertSame('in_storage', $this->batchStatus($batch));
        $this->move($batch, 'transfer', $a->location->uuid, $b->location->uuid, 30.1)->assertCreated();
        $this->assertSame([70.2, 30.1], [$this->onHand($batch, $a->location_id), $this->onHand($batch, $b->location_id)]);
    }

    public function test_more_than_the_available_quantity_is_refused(): void
    {
        $this->signIn(Role::Operator);
        [$a, $b] = [$this->facility(), $this->facility()];
        $batch = $this->batch([], $a);
        $this->move($batch, 'transfer', $a->location->uuid, $b->location->uuid, 100.001)->assertUnprocessable()->assertJsonPath('code', 'insufficient_quantity')->assertJsonPath('details.available_kg', 100);
        $this->move($batch, 'transfer', $a->location->uuid, $b->location->uuid, 60)->assertCreated();
        $this->move($batch, 'transfer', $a->location->uuid, $b->location->uuid, 60)->assertUnprocessable();
        $this->assertSame(40.0, $this->onHand($batch, $a->location_id));
    }

    public function test_impossible_steps_are_refused(): void
    {
        $this->signIn(Role::Operator);
        [$a, $b] = [$this->facility(), $this->facility()];
        $batch = $this->batch();
        [$sea, $port] = [$batch['origin_location_uuid'], $batch['landing_location_uuid']];

        $this->move($batch, 'transfer', $a->location->uuid, $b->location->uuid, 10)->assertJsonPath('code', 'insufficient_quantity');
        $this->move($batch, 'landing', $port, $sea, 10)->assertJsonPath('code', 'invalid_transition');
        $this->move($batch, 'storage', $sea, $port, 10)->assertJsonPath('code', 'invalid_transition');
        $this->move($batch, 'delivery', $sea, $port, 10)->assertJsonValidationErrors('type');
        $this->move($batch, 'landing', $sea, $port, 100, 9)->assertJsonPath('code', 'before_arrival');
        $this->move($batch, 'landing', $sea, $port, 100, 5)->assertCreated();
        $this->move($batch, 'landing', $sea, $port, 1)->assertJsonPath('code', 'insufficient_quantity');
        $this->assertSame('landed', $this->batchStatus($batch));
    }

    public function test_capacity_needs_an_administrator_with_a_reason(): void
    {
        $this->signIn(Role::Operator);
        $small = $this->facility(60);
        $batch = $this->batch();
        [$sea, $port] = [$batch['origin_location_uuid'], $batch['landing_location_uuid']];
        $this->move($batch, 'landing', $sea, $port, 100, 5)->assertCreated();
        $override = ['capacity_override' => true, 'override_reason' => 'Typhoon, no other space'];

        $this->move($batch, 'storage', $port, $small->location->uuid, 80)->assertJsonPath('code', 'capacity_exceeded');
        $this->move($batch, 'storage', $port, $small->location->uuid, 80, 1, $override)->assertJsonPath('code', 'capacity_exceeded');
        $this->signIn(Role::Administrator);
        $this->move($batch, 'storage', $port, $small->location->uuid, 80)->assertJsonPath('code', 'capacity_exceeded');
        $this->move($batch, 'storage', $port, $small->location->uuid, 80, 1, $override)->assertCreated()->assertJsonPath('capacity_override', true);
    }

    public function test_movements_cannot_be_changed_or_deleted(): void
    {
        $this->signIn(Role::Administrator);
        $batch = $this->batch();
        $movement = $this->api('GET', 'batch_movements')->json('data.0.uuid');
        $this->api('PATCH', "batch_movements/$movement", ['quantity_kg' => 1])->assertForbidden();
        $this->api('DELETE', "batch_movements/$movement")->assertForbidden();
        $this->assertSame('registered', $this->batchStatus($batch));
    }

    public function test_inspectors_cannot_move_batches(): void
    {
        $this->signIn(Role::Operator);
        $batch = $this->batch();
        $this->signIn(Role::Inspector);
        $this->move($batch, 'landing', $batch['origin_location_uuid'], $batch['landing_location_uuid'], 10)->assertForbidden();
    }
}
