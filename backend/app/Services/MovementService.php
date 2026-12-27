<?php

namespace App\Services;

use App\Enums\MovementType;
use App\Enums\Role;
use App\Exceptions\DomainRuleException;
use App\Models\BatchMovement;
use App\Models\CatchBatch;
use App\Models\DeliveryItem;
use App\Models\Location;
use App\Models\StorageFacility;
use Carbon\CarbonInterface;

/** The only place that writes to the movement ledger. Call inside WriteGate::run(). */
class MovementService
{
    public function __construct(private StockService $stock) {}

    /** The opening entry of a batch: the whole catch, at the place it was caught. */
    public function register(CatchBatch $batch, ?string $uuid = null): BatchMovement
    {
        return $this->write($batch, MovementType::Registration, [
            'uuid' => $uuid,
            'destination_location_id' => $batch->origin_location_id,
            'quantity_kg' => $batch->quantity_kg,
            'moved_at' => $batch->caught_at,
            'device_id' => $batch->device_id,
        ]);
    }

    /** A landing, storage or transfer entered by a user. */
    public function record(CatchBatch $batch, array $data): BatchMovement
    {
        $type = MovementType::from($data['type']);
        [$sourceTypes, $destinationType] = $type->route();
        $source = Location::findOrFail($data['source_location_id']);
        $destination = Location::findOrFail($data['destination_location_id']);

        if (! in_array($source->type, $sourceTypes, true) || $destination->type !== $destinationType || $source->is($destination)) {
            throw new DomainRuleException('invalid_transition', match ($type) {
                MovementType::Landing => 'A landing goes from the catch area to a landing site.',
                MovementType::Storage => 'Storage goes from a landing site or catch area into a storage facility.',
                default => 'A transfer goes from one storage facility to a different one.',
            });
        }
        $this->assertAvailable($batch, $source, $data['quantity_kg']);
        $this->assertAfterArrival($batch, $source, $data['moved_at']);

        $override = false;
        if ($destinationType === 'storage') {
            $override = $this->assertCapacity($destination, $data['quantity_kg'], (bool) ($data['capacity_override'] ?? false), $data['override_reason'] ?? null);
        }

        return $this->write($batch, $type, [...$data, 'capacity_override' => $override, 'override_reason' => $override ? $data['override_reason'] : null]);
    }

    public function dispatch(DeliveryItem $item, CarbonInterface $at, ?string $uuid): BatchMovement
    {
        $this->assertAvailable($item->batch, $item->source, $item->quantity_kg, $item->delivery_id);
        $this->assertAfterArrival($item->batch, $item->source, $at);

        return $this->write($item->batch, MovementType::Dispatch, [
            'uuid' => $uuid,
            'source_location_id' => $item->source_location_id,
            'destination_location_id' => $item->delivery->destination_location_id,
            'delivery_item_id' => $item->id,
            'quantity_kg' => $item->quantity_kg,
            'moved_at' => $at,
        ]);
    }

    /** Closes a dispatch: what the recipient accepted is delivered and the rest goes back. */
    public function settle(DeliveryItem $item, float $accepted, CarbonInterface $at, ?string $deliveryUuid, ?string $returnUuid): void
    {
        $accepted = StockService::kg($accepted);
        $returned = StockService::kg($item->quantity_kg - $accepted);
        $destination = $item->delivery->destination_location_id;

        if ($accepted > 0) {
            $this->write($item->batch, MovementType::Delivery, [
                'uuid' => $deliveryUuid,
                'source_location_id' => $item->source_location_id,
                'destination_location_id' => $destination,
                'delivery_item_id' => $item->id,
                'quantity_kg' => $accepted,
                'moved_at' => $at,
            ]);
        }
        if ($returned > 0) {
            $this->write($item->batch, MovementType::Return, [
                'uuid' => $returnUuid,
                'source_location_id' => $destination,
                'destination_location_id' => $item->source_location_id,
                'delivery_item_id' => $item->id,
                'quantity_kg' => $returned,
                'moved_at' => $at,
            ]);
        }
    }

    public function assertAvailable(CatchBatch $batch, Location $source, float $quantity, ?int $deliveryId = null): void
    {
        $available = $this->stock->available($batch->id, $source->id, $deliveryId);
        if (StockService::kg($quantity) > $available) {
            throw new DomainRuleException('insufficient_quantity', sprintf('Only %s kg of %s is available at %s.', self::format($available), $batch->batch_code, $source->name), ['available_kg' => $available, 'requested_kg' => StockService::kg($quantity)]);
        }
    }

    private function assertAfterArrival(CatchBatch $batch, Location $source, CarbonInterface $at): void
    {
        $arrived = BatchMovement::where('batch_id', $batch->id)->where('destination_location_id', $source->id)->min('moved_at');
        if ($arrived !== null && $at->lt($arrived)) {
            throw new DomainRuleException('before_arrival', "This is earlier than the batch arrived at {$source->name}. Check the date and time.");
        }
    }

    /** @return bool whether an authorized override was used */
    private function assertCapacity(Location $location, float $quantity, bool $override, ?string $reason): bool
    {
        $facility = StorageFacility::where('location_id', $location->id)->first();
        if ($facility === null || ! $facility->is_active) {
            throw new DomainRuleException('facility_unavailable', "{$location->name} has no active storage facility.");
        }
        $after = StockService::kg($this->stock->load($location->id) + $quantity);
        if ($after <= $facility->capacity_kg) {
            return false;
        }
        if ($override && filled($reason) && auth()->user()?->hasRole(Role::Administrator)) {
            return true;
        }
        throw new DomainRuleException('capacity_exceeded', sprintf('%s would hold %s kg, above its %s kg capacity. An Administrator can authorize this with a reason.', $facility->name, self::format($after), self::format($facility->capacity_kg)), ['capacity_kg' => $facility->capacity_kg, 'resulting_kg' => $after]);
    }

    private function write(CatchBatch $batch, MovementType $type, array $data): BatchMovement
    {
        $movement = BatchMovement::create([...array_filter($data, fn ($v) => $v !== null), 'batch_id' => $batch->id, 'type' => $type->value]);
        $this->stock->refreshStatus($batch);
        app(RiskQueue::class)->add($batch->id);

        return $movement;
    }

    public static function format(float $kg): string
    {
        return rtrim(rtrim(number_format($kg, 3), '0'), '.');
    }
}
