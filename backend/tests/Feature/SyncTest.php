<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\BatchMovement;
use App\Models\CatchBatch;
use App\Models\Operator;
use App\Models\SyncOperation;
use Tests\Support\UsesTestDatabase;
use Tests\TestCase;

class SyncTest extends TestCase
{
    use UsesTestDatabase;

    private function op(string $entity, string $action, string $uuid, array $payload = [], ?int $base = null, ?string $opId = null): array
    {
        return ['op_id' => $opId ?? fake()->uuid(), 'entity' => $entity, 'action' => $action, 'uuid' => $uuid, 'payload' => $payload, 'base_version' => $base, 'created_at' => now()->toIso8601String()];
    }

    private function push(array ...$ops): array
    {
        return $this->api('POST', 'sync/push', ['device_id' => 'phone-1', 'operations' => $ops])->assertOk()->json('results');
    }

    public function test_offline_records_arrive_in_order_with_their_uuids(): void
    {
        $this->signIn(Role::Operator);
        [$place, $port, $fisher, $batch, $opening, $landing] = array_map(fn () => fake()->uuid(), range(1, 6));
        $results = $this->push(
            $this->op('operators', 'create', $fisher, ['name' => 'Offline fisher', 'operator_type' => 'individual']),
            $this->op('locations', 'create', $place, ['name' => 'Bay', 'type' => 'catch_area', 'latitude' => 13.2, 'longitude' => 120.5]),
            $this->op('locations', 'create', $port, ['name' => 'Port', 'type' => 'landing_site', 'latitude' => 13.22, 'longitude' => 120.59]),
            $this->op('catch_batches', 'create', $batch, ['batch_code' => 'MBO-261227-OFFL1', 'species_uuid' => $this->species()->uuid, 'operator_uuid' => $fisher, 'caught_at' => now()->subHours(5)->toIso8601String(), 'quantity_kg' => 42.5, 'origin_location_uuid' => $place, 'landing_location_uuid' => $port, 'product_condition' => 'fresh_chilled', 'movement_uuid' => $opening]),
            $this->op('batch_movements', 'create', $landing, ['batch_uuid' => $batch, 'type' => 'landing', 'source_location_uuid' => $place, 'destination_location_uuid' => $port, 'quantity_kg' => 42.5, 'moved_at' => now()->subHour()->toIso8601String()]),
        );
        $this->assertSame(array_fill(0, 5, 'applied'), array_column($results, 'status'), json_encode($results));
        $this->assertSame('landed', CatchBatch::where('uuid', $batch)->value('status'));
        $this->assertEqualsCanonicalizing([$opening, $landing], BatchMovement::pluck('uuid')->all());
        $this->assertSame('phone-1', CatchBatch::where('uuid', $batch)->value('device_id'));
        $this->assertDatabaseHas('risk_predictions', ['batch_id' => CatchBatch::where('uuid', $batch)->value('id')]);
    }

    public function test_repeating_a_push_changes_nothing(): void
    {
        $this->signIn(Role::Operator);
        $op = $this->op('operators', 'create', fake()->uuid(), ['name' => 'Once', 'operator_type' => 'individual']);
        $first = $this->push($op)[0];
        $again = $this->push($op)[0];
        $this->assertSame(['applied', 'duplicate'], [$first['status'], $again['status']]);
        $this->assertSame($first['server_id'], $again['server_id']);
        // The device lost the operation but still has the record.
        $this->assertSame('applied', $this->push([...$op, 'op_id' => fake()->uuid()])[0]['status']);
        $this->assertSame(1, Operator::count());
        $this->assertDatabaseHas('sync_logs', ['direction' => 'push', 'duplicates' => 1]);
    }

    public function test_an_older_edit_becomes_a_conflict_and_both_versions_are_kept(): void
    {
        $operator = $this->signIn(Role::Operator);
        $fisher = Operator::create(['name' => 'Original', 'operator_type' => 'individual']);
        $this->api('PATCH', "operators/{$fisher->uuid}", ['name' => 'Changed on the web'])->assertOk();

        $result = $this->push($this->op('operators', 'update', $fisher->uuid, ['name' => 'Changed on the boat'], 1))[0];
        $this->assertSame(['conflict', 'version_conflict', 'Changed on the web'], [$result['status'], $result['code'], $result['record']['name']]);
        $this->assertSame('Changed on the web', $fisher->fresh()->name);

        $open = $this->api('GET', 'sync/conflicts')->assertOk()->json('data.0');
        $this->assertSame(['Changed on the boat', 'Changed on the web'], [$open['client_payload']['name'], $open['server_snapshot']['name']]);

        $this->api('POST', "sync/conflicts/{$open['uuid']}/resolve", ['keep' => 'client'])->assertOk()->assertJsonPath('record.name', 'Changed on the boat')->assertJsonPath('record.version', 3);
        $this->api('POST', "sync/conflicts/{$open['uuid']}/resolve", ['keep' => 'server'])->assertStatus(409);
        $this->assertDatabaseHas('audit_logs', ['action' => 'conflict_resolved', 'user_id' => $operator->id]);
    }

    public function test_keeping_the_server_version_leaves_the_record_alone(): void
    {
        $this->signIn(Role::Operator);
        $fisher = Operator::create(['name' => 'A', 'operator_type' => 'individual']);
        $fisher->update(['name' => 'B']);
        $conflict = $this->push($this->op('operators', 'update', $fisher->uuid, ['name' => 'C'], 1))[0]['conflict_uuid'];
        $this->api('POST', "sync/conflicts/$conflict/resolve", ['keep' => 'server'])->assertOk()->assertJsonPath('record.name', 'B');
    }

    public function test_a_status_change_does_not_conflict_with_an_offline_edit(): void
    {
        $this->signIn(Role::Operator);
        $batch = $this->batch();
        $this->move($batch, 'landing', $batch['origin_location_uuid'], $batch['landing_location_uuid'], 100)->assertCreated();
        $this->assertSame('applied', $this->push($this->op('catch_batches', 'update', $batch['uuid'], ['remarks' => 'From the boat'], 1))[0]['status']);
        $this->assertSame(['landed', 'From the boat'], array_values(CatchBatch::where('uuid', $batch['uuid'])->first()->only(['status', 'remarks'])));
    }

    public function test_one_bad_operation_does_not_block_the_others(): void
    {
        $this->signIn(Role::Operator);
        $results = $this->push(
            $this->op('operators', 'create', fake()->uuid(), ['name' => '', 'operator_type' => 'individual']),
            $this->op('operators', 'create', fake()->uuid(), ['name' => 'Fine', 'operator_type' => 'individual']),
            $this->op('fish_species', 'create', fake()->uuid(), ['common_name' => 'X', 'scientific_name' => 'Xus yus']),
            $this->op('batch_movements', 'create', fake()->uuid(), ['batch_uuid' => fake()->uuid(), 'type' => 'landing', 'source_location_uuid' => fake()->uuid(), 'destination_location_uuid' => fake()->uuid(), 'quantity_kg' => 1, 'moved_at' => now()->toIso8601String()]),
        );
        $this->assertSame(['rejected', 'applied', 'rejected', 'rejected'], array_column($results, 'status'));
        $this->assertSame(['validation_failed', 'forbidden', 'validation_failed'], [$results[0]['code'], $results[2]['code'], $results[3]['code']]);
    }

    public function test_an_operation_id_cannot_be_reused_by_another_account(): void
    {
        $this->signIn(Role::Operator);
        $op = $this->op('operators', 'create', fake()->uuid(), ['name' => 'Mine', 'operator_type' => 'individual']);
        $this->push($op);
        $this->signIn(Role::Administrator);
        $this->assertSame('forbidden', $this->push($op)[0]['code']);
        $this->assertSame(1, SyncOperation::count());
    }

    public function test_pull_returns_every_change_once_in_pages_and_marks_deletions(): void
    {
        $this->signIn(Role::Administrator);
        foreach (range(1, 7) as $i) {
            Operator::create(['name' => "Fisher $i", 'operator_type' => 'individual']);
        }
        $cursor = 0;
        $seen = [];
        do {
            $page = $this->api('GET', "sync/pull?cursor=$cursor&limit=3&device_id=web")->assertOk()->json();
            $this->assertLessThanOrEqual(3, count($page['records']));
            foreach ($page['records'] as $r) {
                $seen[] = $r['entity'].$r['record']['uuid'];
            }
            $cursor = $page['cursor'];
        } while ($page['has_more']);
        $this->assertCount(8, $seen); // Seven operators and the signed-in account.
        $this->assertSame($seen, array_unique($seen));
        $this->assertSame([], $this->api('GET', "sync/pull?cursor=$cursor&device_id=web")->json('records'));

        $gone = Operator::first();
        $this->api('DELETE', "operators/{$gone->uuid}")->assertNoContent();
        $changes = $this->api('GET', "sync/pull?cursor=$cursor&device_id=web")->json('records');
        $this->assertCount(1, $changes);
        $this->assertSame($gone->uuid, $changes[0]['record']['uuid']);
        $this->assertNotNull($changes[0]['record']['deleted_at']);
    }

    public function test_offline_delivery_keeps_the_movement_ids_made_on_the_device(): void
    {
        $this->signIn(Role::Operator);
        $store = $this->facility();
        $batch = $this->batch([], $store);
        [$delivery, $item, $out, $in, $back] = array_map(fn () => fake()->uuid(), range(1, 5));
        $results = $this->push(
            $this->op('deliveries', 'create', $delivery, ['delivery_code' => 'DLV-261227-OFFL1', 'recipient_name' => 'Stall', 'destination_location_uuid' => $this->location('delivery_destination')->uuid, 'scheduled_at' => now()->toIso8601String(), 'items' => [['uuid' => $item, 'batch_uuid' => $batch['uuid'], 'source_location_uuid' => $store->location->uuid, 'quantity_kg' => 50]]]),
            $this->op('deliveries', 'dispatch', $delivery, ['dispatched_at' => now()->subMinutes(50)->toIso8601String(), 'items' => [['uuid' => $item, 'movement_uuid' => $out]]]),
            $this->op('deliveries', 'deliver', $delivery, ['delivered_at' => now()->subMinutes(5)->toIso8601String(), 'received_by' => 'Nena', 'items' => [['uuid' => $item, 'delivered_quantity_kg' => 45, 'movement_uuid' => $in, 'return_movement_uuid' => $back]]]),
        );
        $this->assertSame(['applied', 'applied', 'applied'], array_column($results, 'status'), json_encode($results));
        $this->assertEquals(['dispatch' => $out, 'delivery' => $in, 'return' => $back], BatchMovement::whereNotNull('delivery_item_id')->pluck('uuid', 'type')->all());
    }
}
