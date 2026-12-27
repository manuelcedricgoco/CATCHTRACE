<?php

namespace App\Services\Reports;

use App\Enums\Role;
use App\Models\User;

/** The available reports, who may open them and which filters they accept. */
final class ReportCatalog
{
    private const STAFF = [Role::Administrator, Role::Operator];

    private const ADMIN = [Role::Administrator];

    /** @return array<string, array{title:string, description:string, roles:list<Role>, filters:list<string>}> */
    public static function all(): array
    {
        return [
            'catch-volume' => ['title' => 'Catch volume', 'description' => 'Registered catch per day with batch counts and weight.', 'roles' => self::STAFF, 'filters' => ['species', 'operator']],
            'species-distribution' => ['title' => 'Species distribution', 'description' => 'Share of the total catch by species.', 'roles' => self::STAFF, 'filters' => ['operator']],
            'operator-activity' => ['title' => 'Operator activity', 'description' => 'Batches and weight landed by each fishing operator.', 'roles' => self::STAFF, 'filters' => ['species']],
            'batch-movements' => ['title' => 'Batch movements', 'description' => 'Every recorded movement with source, destination and quantity.', 'roles' => self::STAFF, 'filters' => ['species', 'operator']],
            'storage-utilization' => ['title' => 'Storage utilization', 'description' => 'Current load against capacity, with intake during the period.', 'roles' => self::STAFF, 'filters' => []],
            'temperature-monitoring' => ['title' => 'Temperature monitoring', 'description' => 'Recorded readings beside the reference that applied.', 'roles' => self::STAFF, 'filters' => ['species', 'facility']],
            'inspections' => ['title' => 'Inspections', 'description' => 'Batch and facility inspections with grades and findings.', 'roles' => self::STAFF, 'filters' => ['species', 'facility']],
            'distribution' => ['title' => 'Distribution', 'description' => 'Deliveries with dispatched, accepted and returned quantities.', 'roles' => self::STAFF, 'filters' => ['species', 'operator']],
            'risk-monitoring' => ['title' => 'Risk monitoring', 'description' => 'Latest risk assessment of each batch and what caused it.', 'roles' => self::STAFF, 'filters' => ['species', 'operator']],
            'synchronization' => ['title' => 'Synchronization', 'description' => 'Changes received from devices, with conflicts and rejections.', 'roles' => self::ADMIN, 'filters' => []],
        ];
    }

    public static function for(User $user): array
    {
        return array_filter(self::all(), fn ($report) => $user->hasRole(...$report['roles']));
    }
}
