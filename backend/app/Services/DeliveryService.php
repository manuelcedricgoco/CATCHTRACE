<?php

namespace App\Services;

use App\Exceptions\DomainRuleException;
use App\Models\Delivery;
use App\Models\DeliveryItem;
use App\Models\Location;
use Carbon\CarbonInterface;
use Illuminate\Validation\ValidationException;

/** Delivery lifecycle: scheduled, then in transit, then delivered or returned. Call inside WriteGate::run(). */
class DeliveryService
{
    public function __construct(private MovementService $movements) {}

    /** @param list<array> $items */
    public function create(array $data, array $items): Delivery
    {
        $this->assertDestination($data['destination_location_id']);
        $delivery = Delivery::create([...$data, 'status' => 'scheduled']);
        $this->syncItems($delivery, $items);

        return $delivery->load('items');
    }

    public function update(Delivery $delivery, array $data, ?array $items): Delivery
    {
        $this->assertStatus($delivery, ['scheduled'], 'Only a scheduled delivery can be edited.');
        $this->assertDestination($data['destination_location_id']);
        $delivery->update($data);
        if ($items !== null) {
            $delivery->items()->whereNotIn('uuid', array_column($items, 'uuid'))->get()->each->delete();
            $this->syncItems($delivery, $items);
        }

        return $delivery->load('items');
    }

    /** @param array<string, array> $itemInput keyed by item UUID, holds the movement UUIDs made offline */
    public function dispatch(Delivery $delivery, CarbonInterface $at, array $itemInput): Delivery
    {
        $this->assertStatus($delivery, ['scheduled'], 'This delivery has already left or was cancelled.');
        foreach ($delivery->items as $item) {
            $this->movements->dispatch($item, $at, $itemInput[$item->uuid]['movement_uuid'] ?? null);
        }
        $delivery->update(['status' => 'in_transit', 'dispatched_at' => $at]);

        return $delivery;
    }

    public function deliver(Delivery $delivery, CarbonInterface $at, string $receivedBy, array $itemInput): Delivery
    {
        $this->assertStatus($delivery, ['in_transit'], 'Only a delivery in transit can be confirmed.');
        $this->assertAfterDispatch($delivery, $at);
        $total = 0.0;
        foreach ($delivery->items as $item) {
            $input = $itemInput[$item->uuid] ?? [];
            $accepted = StockService::kg($input['delivered_quantity_kg'] ?? $item->quantity_kg);
            if ($accepted < 0 || $accepted > $item->quantity_kg) {
                throw new DomainRuleException('invalid_delivered_quantity', "The accepted quantity must be between 0 and {$item->quantity_kg} kg.");
            }
            $this->movements->settle($item, $accepted, $at, $input['movement_uuid'] ?? null, $input['return_movement_uuid'] ?? null);
            $item->update(['delivered_quantity_kg' => $accepted]);
            $total += $accepted;
        }
        if ($total <= 0) {
            throw new DomainRuleException('nothing_delivered', 'Nothing was accepted. Record this delivery as returned instead.');
        }
        $delivery->update(['status' => 'delivered', 'delivered_at' => $at, 'received_by' => $receivedBy]);

        return $delivery;
    }

    /** Cancels a delivery that has not left, or brings back one that has. */
    public function cancel(Delivery $delivery, CarbonInterface $at, ?string $reason, array $itemInput): Delivery
    {
        $this->assertStatus($delivery, ['scheduled', 'in_transit'], 'This delivery is already closed.');
        $status = 'cancelled';
        if ($delivery->status === 'in_transit') {
            $this->assertAfterDispatch($delivery, $at);
            $status = 'returned';
            foreach ($delivery->items as $item) {
                $this->movements->settle($item, 0, $at, null, $itemInput[$item->uuid]['return_movement_uuid'] ?? null);
                $item->update(['delivered_quantity_kg' => 0]);
            }
        }
        $delivery->update(['status' => $status, 'remarks' => trim(($delivery->remarks ? $delivery->remarks."\n" : '').($reason ?? '')) ?: null]);

        return $delivery;
    }

    private function syncItems(Delivery $delivery, array $items): void
    {
        foreach ($items as $index => $item) {
            $record = DeliveryItem::withTrashed()->where('uuid', $item['uuid'] ?? '')->first();
            if ($record !== null && $record->delivery_id !== $delivery->id) {
                throw ValidationException::withMessages(["items.$index.uuid" => 'This item belongs to another delivery.']);
            }
            $record ??= new DeliveryItem(array_filter(['uuid' => $item['uuid'] ?? null]));
            $record->fill([
                'delivery_id' => $delivery->id,
                'batch_id' => $item['batch_id'],
                'source_location_id' => $item['source_location_id'],
                'quantity_kg' => $item['quantity_kg'],
                'device_id' => $delivery->device_id,
                'deleted_at' => null,
            ]);
            $source = Location::findOrFail($item['source_location_id']);
            if (! in_array($source->type, ['storage', 'landing_site'], true)) {
                throw new DomainRuleException('invalid_transition', 'Deliveries leave from a storage facility or a landing site.');
            }
            // Counts what this delivery's other lines already reserve, so two lines cannot share stock.
            $sameStock = array_sum(array_map(
                fn ($other) => $other['batch_id'] === $item['batch_id'] && $other['source_location_id'] === $item['source_location_id'] ? $other['quantity_kg'] : 0,
                $items,
            ));
            $this->movements->assertAvailable($record->batch()->firstOrFail(), $source, $sameStock, $delivery->id);
            $record->save();
        }
    }

    private function assertStatus(Delivery $delivery, array $allowed, string $message): void
    {
        if (! in_array($delivery->status, $allowed, true)) {
            throw new DomainRuleException('invalid_delivery_status', $message, ['status' => $delivery->status]);
        }
    }

    private function assertAfterDispatch(Delivery $delivery, CarbonInterface $at): void
    {
        if ($at->lt($delivery->dispatched_at)) {
            throw new DomainRuleException('before_dispatch', 'This is earlier than the dispatch time. Check the date and time.');
        }
    }

    private function assertDestination(int $locationId): void
    {
        if (Location::find($locationId)?->type !== 'delivery_destination') {
            throw ValidationException::withMessages(['destination_location_uuid' => 'Choose a delivery destination.']);
        }
    }
}
