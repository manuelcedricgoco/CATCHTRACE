<?php

namespace App\Records;

use App\Models\User;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/** Every record type that synchronizes, in the order one depends on another. */
class RecordRegistry
{
    private const DEFINITIONS = [
        'operators' => OperatorRecord::class,
        'vessels' => VesselRecord::class,
        'fish_species' => FishSpeciesRecord::class,
        'temperature_thresholds' => TemperatureThresholdRecord::class,
        'locations' => LocationRecord::class,
        'storage_facilities' => StorageFacilityRecord::class,
        'catch_batches' => CatchBatchRecord::class,
        'deliveries' => DeliveryRecord::class,
        'delivery_items' => DeliveryItemRecord::class,
        'batch_movements' => BatchMovementRecord::class,
        'temperature_logs' => TemperatureLogRecord::class,
        'handling_logs' => HandlingLogRecord::class,
        'inspections' => InspectionRecord::class,
        'attachments' => AttachmentRecord::class,
        'risk_predictions' => RiskPredictionRecord::class,
    ];

    public static function names(): array
    {
        return array_keys(self::DEFINITIONS);
    }

    public function get(string $entity): RecordDefinition
    {
        return app(self::DEFINITIONS[$entity] ?? throw new NotFoundHttpException('Unknown record type.'));
    }

    /** @return iterable<string, RecordDefinition> */
    public function all(): iterable
    {
        foreach (self::DEFINITIONS as $entity => $class) {
            yield $entity => app($class);
        }
    }

    /** What other devices need to show who did what. */
    public static function presentAccount(User $user): array
    {
        return ['id' => $user->id, 'uuid' => $user->uuid, 'version' => 1, 'name' => $user->name, 'role' => $user->role->value, 'is_active' => $user->is_active, 'deleted_at' => null, 'created_at' => $user->created_at?->format('Y-m-d\TH:i:s\Z'), 'updated_at' => $user->updated_at?->format('Y-m-d\TH:i:s\Z')];
    }
}
