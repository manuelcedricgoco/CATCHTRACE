<?php

namespace App\Services\Reports;

use App\Models\FishSpecies;
use App\Models\Operator;
use App\Models\StorageFacility;
use App\Services\MovementService;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Reads report data straight from the database.
 *
 * Every report has the same shape (columns, rows, summary), so the screen, PDF and Excel versions
 * always show the same numbers.
 */
class ReportBuilder
{
    private const ZONE = 'Asia/Manila';

    private CarbonImmutable $from;

    private CarbonImmutable $to;

    private array $filters;

    /** @param array{from:string, to:string, search?:?string, species?:?string, operator?:?string, facility?:?string} $filters */
    public function build(string $key, array $filters): array
    {
        $this->filters = $filters;
        $this->from = CarbonImmutable::parse($filters['from'], self::ZONE)->startOfDay()->utc();
        $this->to = CarbonImmutable::parse($filters['to'], self::ZONE)->endOfDay()->utc();

        ['columns' => $columns, 'rows' => $rows, 'summary' => $summary] = $this->{Str::camel($key)}();
        $rows = collect($rows)->map(fn ($r) => (array) $r)->values();
        if ($term = Str::lower(trim((string) ($filters['search'] ?? '')))) {
            $rows = $rows->filter(fn ($r) => Str::contains(Str::lower(implode(' ', array_map(strval(...), array_filter($r, is_scalar(...))))), $term))->values();
        }

        return [
            'key' => $key,
            'title' => ReportCatalog::all()[$key]['title'],
            'description' => ReportCatalog::all()[$key]['description'],
            'period' => ['from' => $filters['from'], 'to' => $filters['to']],
            'applied_filters' => $this->filterLabels(),
            'columns' => $columns,
            'rows' => $rows->all(),
            'summary' => $summary($rows),
            'generated_at' => now()->utc()->format('Y-m-d\TH:i:s\Z'),
        ];
    }

    private function catchVolume(): array
    {
        // Philippine time has no daylight saving, so a fixed offset gives the correct local day.
        $day = "DATE(DATE_ADD(b.caught_at, INTERVAL 8 HOUR))";
        $rows = $this->batches()->selectRaw("$day AS day, COUNT(*) AS batches, SUM(b.quantity_kg) AS quantity, COUNT(DISTINCT b.operator_id) AS operators, COUNT(DISTINCT b.species_id) AS species")
            ->groupByRaw($day)->orderByRaw($day)->get();

        return [
            'columns' => [self::col('day', 'Catch date', 'date'), self::col('batches', 'Batches', 'number'), self::col('operators', 'Operators', 'number'), self::col('species', 'Species', 'number'), self::col('quantity', 'Quantity (kg)', 'kg')],
            'rows' => $rows,
            'summary' => fn (Collection $r) => [['Days with catch', $r->count()], ['Batches', $r->sum('batches')], ['Total catch', self::kg($r->sum('quantity'))]],
        ];
    }

    private function speciesDistribution(): array
    {
        $rows = $this->batches()->join('fish_species as s', 's.id', '=', 'b.species_id')
            ->selectRaw('s.common_name, s.scientific_name, COUNT(*) AS batches, SUM(b.quantity_kg) AS quantity')
            ->groupBy('s.id', 's.common_name', 's.scientific_name')->orderByDesc('quantity')->get();
        $total = (float) $rows->sum('quantity');
        $rows->each(fn ($r) => $r->share = $total > 0 ? round($r->quantity / $total * 100, 1) : 0);

        return [
            'columns' => [self::col('common_name', 'Species'), self::col('scientific_name', 'Scientific name', 'italic'), self::col('batches', 'Batches', 'number'), self::col('quantity', 'Quantity (kg)', 'kg'), self::col('share', 'Share', 'percent')],
            'rows' => $rows,
            'summary' => fn (Collection $r) => [['Species', $r->count()], ['Most caught', $r->first()['common_name'] ?? 'None'], ['Total catch', self::kg($r->sum('quantity'))]],
        ];
    }

    private function operatorActivity(): array
    {
        $rows = $this->batches()->join('operators as o', 'o.id', '=', 'b.operator_id')
            ->selectRaw('o.name, o.operator_type, COUNT(*) AS batches, COUNT(DISTINCT b.vessel_id) AS vessels, SUM(b.quantity_kg) AS quantity, MAX(b.caught_at) AS last_catch')
            ->groupBy('o.id', 'o.name', 'o.operator_type')->orderByDesc('quantity')->get();

        return [
            'columns' => [self::col('name', 'Operator'), self::col('operator_type', 'Type', 'label'), self::col('vessels', 'Vessels used', 'number'), self::col('batches', 'Batches', 'number'), self::col('quantity', 'Quantity (kg)', 'kg'), self::col('last_catch', 'Last catch', 'datetime')],
            'rows' => $rows,
            'summary' => fn (Collection $r) => [['Active operators', $r->count()], ['Batches', $r->sum('batches')], ['Total catch', self::kg($r->sum('quantity'))]],
        ];
    }

    private function batchMovements(): array
    {
        $rows = $this->applyBatchFilters(DB::table('batch_movements as m')->whereNull('m.deleted_at')->whereBetween('m.moved_at', [$this->from, $this->to])->join('catch_batches as b', 'b.id', '=', 'm.batch_id'))
            ->leftJoin('locations as src', 'src.id', '=', 'm.source_location_id')->join('locations as dst', 'dst.id', '=', 'm.destination_location_id')->leftJoin('users as u', 'u.id', '=', 'm.created_by')
            ->orderBy('m.moved_at')->orderBy('m.id')
            ->get(['m.moved_at', 'b.batch_code', 'm.type', 'src.name as source', 'dst.name as destination', 'm.quantity_kg as quantity', 'u.name as recorded_by']);

        return [
            'columns' => [self::col('moved_at', 'Date and time', 'datetime'), self::col('batch_code', 'Batch', 'code'), self::col('type', 'Movement', 'label'), self::col('source', 'From'), self::col('destination', 'To'), self::col('quantity', 'Quantity (kg)', 'kg'), self::col('recorded_by', 'Recorded by')],
            'rows' => $rows,
            'summary' => fn (Collection $r) => [['Movements', $r->count()], ['Batches moved', $r->pluck('batch_code')->unique()->count()], ['Stored', self::kg($r->where('type', 'storage')->sum('quantity'))]],
        ];
    }

    private function storageUtilization(): array
    {
        $rows = DB::table('storage_facilities as f')->whereNull('f.deleted_at')->join('locations as l', 'l.id', '=', 'f.location_id')
            ->leftJoinSub(DB::table('batch_positions')->where('state', 'on_hand')->selectRaw('location_id, SUM(quantity_kg) AS load_kg, COUNT(DISTINCT batch_id) AS batches')->groupBy('location_id'), 'p', 'p.location_id', '=', 'f.location_id')
            ->leftJoinSub(DB::table('batch_movements')->whereNull('deleted_at')->whereIn('type', ['storage', 'transfer'])->whereBetween('moved_at', [$this->from, $this->to])->selectRaw('destination_location_id, SUM(quantity_kg) AS intake')->groupBy('destination_location_id'), 'i', 'i.destination_location_id', '=', 'f.location_id')
            ->orderBy('f.name')
            ->get(['f.code', 'f.name', 'f.storage_type', DB::raw('COALESCE(i.intake, 0) AS intake'), DB::raw('COALESCE(p.batches, 0) AS batches'), DB::raw('COALESCE(p.load_kg, 0) AS load_kg'), 'f.capacity_kg', DB::raw('ROUND(COALESCE(p.load_kg, 0) / f.capacity_kg * 100, 1) AS used')]);

        return [
            'columns' => [self::col('code', 'Code', 'code'), self::col('name', 'Facility'), self::col('storage_type', 'Type', 'label'), self::col('intake', 'Intake in period (kg)', 'kg'), self::col('batches', 'Batches now', 'number'), self::col('load_kg', 'Stored now (kg)', 'kg'), self::col('capacity_kg', 'Capacity (kg)', 'kg'), self::col('used', 'Used', 'percent')],
            'rows' => $rows,
            'summary' => fn (Collection $r) => [['Facilities', $r->count()], ['Stored now', self::kg($r->sum('load_kg'))], ['Total capacity', self::kg($r->sum('capacity_kg'))]],
        ];
    }

    private function temperatureMonitoring(): array
    {
        $query = DB::table('temperature_logs as t')->whereNull('t.deleted_at')->whereBetween('t.measured_at', [$this->from, $this->to])
            ->leftJoin('catch_batches as b', 'b.id', '=', 't.batch_id')->leftJoin('storage_facilities as f', 'f.id', '=', 't.facility_id')->leftJoin('users as u', 'u.id', '=', 't.created_by');
        $rows = $this->applyBatchFilters($query, false)->when($this->id(StorageFacility::class, 'facility'), fn ($q, $id) => $q->where('t.facility_id', $id))
            ->orderBy('t.measured_at')->orderBy('t.id')
            ->get(['t.measured_at', 'b.batch_code', 'f.name as facility', 't.measurement_point', 't.method', 't.celsius', 't.threshold_max as reference', 't.evaluation', 'u.name as recorded_by']);

        return [
            'columns' => [self::col('measured_at', 'Date and time', 'datetime'), self::col('batch_code', 'Batch', 'code'), self::col('facility', 'Facility'), self::col('measurement_point', 'Measured at', 'label'), self::col('method', 'Method', 'label'), self::col('celsius', 'Recorded (°C)', 'celsius'), self::col('reference', 'Reference max (°C)', 'celsius'), self::col('evaluation', 'System result', 'status'), self::col('recorded_by', 'Recorded by')],
            'rows' => $rows,
            'summary' => fn (Collection $r) => [['Readings', $r->count()], ['Within reference', $r->where('evaluation', 'within')->count()], ['Warnings', $r->where('evaluation', 'warning')->count()], ['Critical', $r->where('evaluation', 'critical')->count()]],
        ];
    }

    private function inspections(): array
    {
        $query = DB::table('inspections as i')->whereNull('i.deleted_at')->whereBetween('i.inspected_at', [$this->from, $this->to])
            ->leftJoin('catch_batches as b', 'b.id', '=', 'i.batch_id')->leftJoin('storage_facilities as f', 'f.id', '=', 'i.facility_id')->leftJoin('users as u', 'u.id', '=', 'i.created_by');
        $rows = $this->applyBatchFilters($query, false)->when($this->id(StorageFacility::class, 'facility'), fn ($q, $id) => $q->where('i.facility_id', $id))
            ->orderBy('i.inspected_at')->orderBy('i.id')
            ->get(['i.inspected_at', 'b.batch_code', 'f.name as facility', 'i.grade', 'i.odor', 'i.eyes', 'i.gills', 'i.texture', 'i.remarks', 'u.name as inspector']);

        return [
            'columns' => [self::col('inspected_at', 'Date and time', 'datetime'), self::col('batch_code', 'Batch', 'code'), self::col('facility', 'Facility'), self::col('grade', 'Grade', 'status'), self::col('odor', 'Odor', 'label'), self::col('eyes', 'Eyes', 'label'), self::col('gills', 'Gills', 'label'), self::col('texture', 'Texture', 'label'), self::col('remarks', 'Remarks'), self::col('inspector', 'Inspector')],
            'rows' => $rows,
            'summary' => fn (Collection $r) => [['Inspections', $r->count()], ['Good', $r->where('grade', 'good')->count()], ['Acceptable', $r->where('grade', 'acceptable')->count()], ['Poor or rejected', $r->whereIn('grade', ['poor', 'rejected'])->count()]],
        ];
    }

    private function distribution(): array
    {
        $rows = $this->applyBatchFilters(DB::table('delivery_items as di')->whereNull('di.deleted_at')->join('deliveries as d', 'd.id', '=', 'di.delivery_id')->whereNull('d.deleted_at')->whereBetween('d.scheduled_at', [$this->from, $this->to])->join('catch_batches as b', 'b.id', '=', 'di.batch_id'))
            ->join('locations as dst', 'dst.id', '=', 'd.destination_location_id')
            ->orderBy('d.scheduled_at')->orderBy('di.id')
            ->get(['d.delivery_code', 'd.scheduled_at', 'd.recipient_name', 'dst.name as destination', 'b.batch_code', 'd.status', 'di.quantity_kg as quantity', 'di.delivered_quantity_kg as accepted', DB::raw('CASE WHEN di.delivered_quantity_kg IS NULL THEN NULL ELSE di.quantity_kg - di.delivered_quantity_kg END AS returned')]);

        return [
            'columns' => [self::col('delivery_code', 'Delivery', 'code'), self::col('scheduled_at', 'Scheduled', 'datetime'), self::col('recipient_name', 'Recipient'), self::col('destination', 'Destination'), self::col('batch_code', 'Batch', 'code'), self::col('status', 'Status', 'status'), self::col('quantity', 'Planned (kg)', 'kg'), self::col('accepted', 'Accepted (kg)', 'kg'), self::col('returned', 'Returned (kg)', 'kg')],
            'rows' => $rows,
            'summary' => fn (Collection $r) => [['Deliveries', $r->pluck('delivery_code')->unique()->count()], ['Planned', self::kg($r->sum('quantity'))], ['Accepted', self::kg($r->sum('accepted'))], ['Returned', self::kg($r->sum('returned'))]],
        ];
    }

    private function riskMonitoring(): array
    {
        $latest = DB::table('risk_predictions')->selectRaw('batch_id, MAX(id) AS id')->whereNull('deleted_at')->whereBetween('predicted_at', [$this->from, $this->to])->groupBy('batch_id');
        $rows = $this->applyBatchFilters(DB::table('risk_predictions as r')->joinSub($latest, 'x', 'x.id', '=', 'r.id')->join('catch_batches as b', 'b.id', '=', 'r.batch_id')->whereNull('b.deleted_at'))
            ->join('fish_species as s', 's.id', '=', 'b.species_id')->orderByDesc('r.score')
            ->get(['b.batch_code', 's.common_name', 'b.status as batch_status', 'r.risk_level', 'r.score', 'r.data_completeness', 'r.engine', 'r.model_version', 'r.predicted_at', 'r.factors'])
            ->map(function ($r) {
                $top = collect(json_decode($r->factors, true))->firstWhere(fn ($f) => ($f['points'] ?? 0) > 0);
                $r->main_factor = $top['label'] ?? 'None';
                $r->coverage = round($r->data_completeness * 100, 1);
                unset($r->factors, $r->data_completeness);

                return $r;
            });

        return [
            'columns' => [self::col('batch_code', 'Batch', 'code'), self::col('common_name', 'Species'), self::col('batch_status', 'Batch status', 'status'), self::col('risk_level', 'Risk', 'status'), self::col('score', 'Score', 'decimal'), self::col('main_factor', 'Main factor'), self::col('coverage', 'Temperature coverage', 'percent'), self::col('engine', 'Method', 'label'), self::col('model_version', 'Version', 'code'), self::col('predicted_at', 'Assessed', 'datetime')],
            'rows' => $rows,
            'summary' => fn (Collection $r) => [['Batches', $r->count()], ['High', $r->where('risk_level', 'high')->count()], ['Moderate', $r->where('risk_level', 'moderate')->count()], ['Low', $r->where('risk_level', 'low')->count()]],
        ];
    }

    private function synchronization(): array
    {
        $rows = DB::table('sync_logs as l')->join('users as u', 'u.id', '=', 'l.user_id')->whereBetween('l.created_at', [$this->from, $this->to])->where('l.direction', 'push')
            ->orderBy('l.created_at')->orderBy('l.id')->get(['l.created_at', 'u.name as account', 'l.device_id', 'l.received', 'l.applied', 'l.duplicates', 'l.conflicts', 'l.rejected']);

        return [
            'columns' => [self::col('created_at', 'Date and time', 'datetime'), self::col('account', 'Account'), self::col('device_id', 'Device', 'code'), self::col('received', 'Received', 'number'), self::col('applied', 'Applied', 'number'), self::col('duplicates', 'Repeated', 'number'), self::col('conflicts', 'Conflicts', 'number'), self::col('rejected', 'Rejected', 'number')],
            'rows' => $rows,
            'summary' => fn (Collection $r) => [['Synchronizations', $r->count()], ['Applied', $r->sum('applied')], ['Conflicts', $r->sum('conflicts')], ['Rejected', $r->sum('rejected')]],
        ];
    }

    private function batches(): Builder
    {
        return $this->applyBatchFilters(DB::table('catch_batches as b')->whereBetween('b.caught_at', [$this->from, $this->to]));
    }

    private function applyBatchFilters(Builder $query, bool $batchRequired = true): Builder
    {
        return $query
            ->when($batchRequired, fn ($q) => $q->whereNull('b.deleted_at'))
            ->when($this->id(FishSpecies::class, 'species'), fn ($q, $id) => $q->where('b.species_id', $id))
            ->when($this->id(Operator::class, 'operator'), fn ($q, $id) => $q->where('b.operator_id', $id));
    }

    private function id(string $model, string $filter): ?int
    {
        return empty($this->filters[$filter]) ? null : $model::withTrashed()->where('uuid', $this->filters[$filter])->value('id');
    }

    private function filterLabels(): array
    {
        $labels = [];
        foreach (['species' => [FishSpecies::class, 'common_name'], 'operator' => [Operator::class, 'name'], 'facility' => [StorageFacility::class, 'name']] as $filter => [$model, $column]) {
            if (! empty($this->filters[$filter])) {
                $labels[ucfirst($filter)] = $model::withTrashed()->where('uuid', $this->filters[$filter])->value($column);
            }
        }
        if (! empty($this->filters['search'])) {
            $labels['Search'] = $this->filters['search'];
        }

        return $labels;
    }

    private static function col(string $key, string $label, string $type = 'text'): array
    {
        return compact('key', 'label', 'type');
    }

    private static function kg(float|string|null $value): string
    {
        return MovementService::format((float) $value).' kg';
    }
}
