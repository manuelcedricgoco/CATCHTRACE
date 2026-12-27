<?php

namespace App\Services;

use App\Enums\BatchStatus;
use App\Models\CatchBatch;
use App\Models\Location;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/** Answers "how much of this batch is where" from the movement ledger. */
class StockService
{
    public static function kg(float|string|null $value): float
    {
        return round((float) $value, 3);
    }

    /** @return Collection<int, object{location_id:int, state:string, quantity_kg:float}> */
    public function positions(int $batchId): Collection
    {
        return DB::table('batch_positions')->where('batch_id', $batchId)->get()
            ->map(fn ($row) => (object) ['location_id' => (int) $row->location_id, 'state' => $row->state, 'quantity_kg' => self::kg($row->quantity_kg)]);
    }

    public function onHand(int $batchId, int $locationId): float
    {
        return self::kg($this->positions($batchId)->where('state', 'on_hand')->where('location_id', $locationId)->sum('quantity_kg'));
    }

    /** Quantity promised to deliveries that have not left yet. */
    public function reserved(int $batchId, int $locationId, ?int $exceptDeliveryId = null): float
    {
        return self::kg(DB::table('delivery_items')
            ->join('deliveries', 'deliveries.id', '=', 'delivery_items.delivery_id')
            ->where('deliveries.status', 'scheduled')
            ->whereNull('deliveries.deleted_at')
            ->whereNull('delivery_items.deleted_at')
            ->where('delivery_items.batch_id', $batchId)
            ->where('delivery_items.source_location_id', $locationId)
            ->when($exceptDeliveryId, fn ($q) => $q->where('deliveries.id', '!=', $exceptDeliveryId))
            ->sum('delivery_items.quantity_kg'));
    }

    public function available(int $batchId, int $locationId, ?int $exceptDeliveryId = null): float
    {
        return self::kg($this->onHand($batchId, $locationId) - $this->reserved($batchId, $locationId, $exceptDeliveryId));
    }

    /** Everything stored at a location right now, across all batches. */
    public function load(int $locationId): float
    {
        return self::kg(DB::table('batch_positions')->where('location_id', $locationId)->where('state', 'on_hand')->sum('quantity_kg'));
    }

    public function refreshStatus(CatchBatch $batch): void
    {
        $positions = $this->positions($batch->id);
        $onHand = $positions->where('state', 'on_hand');
        $types = Location::withTrashed()->whereIn('id', $onHand->pluck('location_id'))->pluck('type');

        $status = match (true) {
            $positions->where('state', 'in_transit')->isNotEmpty() => BatchStatus::InTransit,
            $onHand->isEmpty() => BatchStatus::Delivered,
            $positions->where('state', 'delivered')->isNotEmpty() => BatchStatus::PartiallyDelivered,
            $types->contains('storage') => BatchStatus::InStorage,
            $types->contains('landing_site') => BatchStatus::Landed,
            default => BatchStatus::Registered,
        };
        // Saving even when unchanged would create noise in the audit trail and in sync.
        if ($batch->status !== $status->value) {
            $batch->update(['status' => $status->value]);
        }
    }
}
