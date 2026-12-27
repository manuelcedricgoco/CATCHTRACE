<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\CatchBatch;
use App\Models\StorageFacility;
use App\Services\StockService;
use Tests\Support\UsesTestDatabase;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class DeliveryTest extends TestCase
{
    use UsesTestDatabase;

    private StorageFacility $store;

    private array $batch;

    protected function setUp(): void
    {
        parent::setUp();
        $this->signIn(Role::Operator);
        $this->store = $this->facility();
        $this->batch = $this->batch([], $this->store);
    }

    private function schedule(float ...$quantities): TestResponse
    {
        return $this->api('POST', 'deliveries', [
            'recipient_name' => 'Market stall', 'destination_location_uuid' => $this->location('delivery_destination')->uuid, 'scheduled_at' => now()->toIso8601String(),
            'items' => array_map(fn ($kg) => ['batch_uuid' => $this->batch['uuid'], 'source_location_uuid' => $this->store->location->uuid, 'quantity_kg' => $kg], $quantities),
        ]);
    }

    /** @return array<string, float> total per state */
    private function ledger(): array
    {
        return app(StockService::class)->positions(CatchBatch::where('uuid', $this->batch['uuid'])->value('id'))->groupBy('state')->map(fn ($g) => round($g->sum('quantity_kg'), 3))->sortKeys()->all();
    }

    private function at(int $minutesAgo): string
    {
        return now()->subMinutes($minutesAgo)->toIso8601String();
    }

    public function test_partial_delivery_reconciles_accepted_and_returned_quantities(): void
    {
        $delivery = $this->schedule(60)->assertCreated()->assertJsonPath('status', 'scheduled')->json();
        $this->assertSame(['on_hand' => 100.0], $this->ledger());

        $this->api('POST', "deliveries/{$delivery['uuid']}/dispatch", ['dispatched_at' => $this->at(60)])->assertOk()->assertJsonPath('status', 'in_transit');
        $this->assertSame(['in_transit' => 60.0, 'on_hand' => 40.0], $this->ledger());

        $this->api('POST', "deliveries/{$delivery['uuid']}/deliver", ['delivered_at' => $this->at(10), 'received_by' => 'Nena', 'items' => [['uuid' => $delivery['items'][0]['uuid'], 'delivered_quantity_kg' => 52.5]]])->assertOk()->assertJsonPath('status', 'delivered')->assertJsonPath('items.0.delivered_quantity_kg', 52.5);
        $this->assertSame(['delivered' => 52.5, 'on_hand' => 47.5], $this->ledger());
        $this->assertSame('partially_delivered', CatchBatch::where('uuid', $this->batch['uuid'])->value('status'));
    }

    public function test_scheduled_quantity_is_reserved(): void
    {
        $this->schedule(70)->assertCreated();
        $this->schedule(31)->assertJsonPath('code', 'insufficient_quantity')->assertJsonPath('details.available_kg', 30);
        $this->schedule(20, 20)->assertJsonPath('code', 'insufficient_quantity');
        $this->move($this->batch, 'transfer', $this->store->location->uuid, $this->facility()->location->uuid, 50)->assertJsonPath('code', 'insufficient_quantity');
        $this->schedule(30)->assertCreated();
    }

    public function test_full_delivery_completes_the_batch(): void
    {
        $uuid = $this->schedule(100)->json('uuid');
        $this->api('POST', "deliveries/$uuid/dispatch", ['dispatched_at' => $this->at(60)])->assertOk();
        $this->api('POST', "deliveries/$uuid/deliver", ['delivered_at' => $this->at(10), 'received_by' => 'Nena'])->assertOk();
        $this->assertSame(['delivered' => 100.0], $this->ledger());
        $this->assertSame('delivered', CatchBatch::where('uuid', $this->batch['uuid'])->value('status'));
    }

    public function test_steps_out_of_order_are_refused(): void
    {
        $uuid = $this->schedule(50)->json('uuid');
        $deliver = ['delivered_at' => $this->at(10), 'received_by' => 'Nena'];
        $this->api('POST', "deliveries/$uuid/deliver", $deliver)->assertJsonPath('code', 'invalid_delivery_status');
        $this->api('POST', "deliveries/$uuid/dispatch", ['dispatched_at' => $this->at(60)])->assertOk();
        $this->api('POST', "deliveries/$uuid/dispatch", ['dispatched_at' => $this->at(50)])->assertJsonPath('code', 'invalid_delivery_status');
        $this->api('PATCH', "deliveries/$uuid", ['recipient_name' => 'Other'])->assertJsonPath('code', 'invalid_delivery_status');
        $this->api('POST', "deliveries/$uuid/deliver", ['delivered_at' => $this->at(90), 'received_by' => 'Nena'])->assertJsonPath('code', 'before_dispatch');
    }

    public function test_a_returned_delivery_restores_the_stock(): void
    {
        $uuid = $this->schedule(50)->json('uuid');
        $this->api('POST', "deliveries/$uuid/dispatch", ['dispatched_at' => $this->at(60)])->assertOk();
        $this->api('POST', "deliveries/$uuid/cancel", ['cancelled_at' => $this->at(5), 'reason' => 'Road closed'])->assertOk()->assertJsonPath('status', 'returned');
        $this->assertSame(['on_hand' => 100.0], $this->ledger());
        $this->assertSame('in_storage', CatchBatch::where('uuid', $this->batch['uuid'])->value('status'));
    }
}
