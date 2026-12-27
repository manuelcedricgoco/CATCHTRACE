<?php

namespace App\Records;

use App\Enums\Role;
use App\Models\CatchBatch;
use App\Models\Delivery;
use App\Models\Location;
use App\Services\DeliveryService;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class DeliveryRecord extends RecordDefinition
{
    public function __construct(private DeliveryService $deliveries, private DeliveryItemRecord $items) {}

    public function model(): string
    {
        return Delivery::class;
    }

    public function permissions(): array
    {
        $staff = [Role::Administrator, Role::Operator];

        return ['create' => $staff, 'update' => $staff, 'dispatch' => $staff, 'deliver' => $staff, 'cancel' => $staff];
    }

    public function rules(?Model $record): array
    {
        return [
            'delivery_code' => ['sometimes', 'required', 'string', 'regex:/^DLV-\d{6}-[0-9A-Z]{5}$/', Rule::unique('deliveries')->ignore($record)],
            'recipient_name' => ['required', 'string', 'max:150'],
            'recipient_contact' => ['nullable', 'string', 'max:30', 'regex:/^[0-9+()\-\s]{7,30}$/'],
            'destination_location_uuid' => ['required', 'uuid'],
            'vehicle' => ['nullable', 'string', 'max:80'],
            'scheduled_at' => ['required', 'date', 'after:2000-01-01', 'before:+1 year'],
            'remarks' => ['nullable', 'string', 'max:2000'],
            'items' => [$record ? 'sometimes' : 'required', 'array', 'min:1', 'max:50'],
            'items.*.uuid' => ['nullable', 'uuid', 'distinct'],
            'items.*.batch_uuid' => ['required', 'uuid'],
            'items.*.source_location_uuid' => ['required', 'uuid'],
            'items.*.quantity_kg' => ['required', 'numeric', 'gt:0', 'max:1000000', 'decimal:0,3'],
        ];
    }

    protected function clean(array $input, ?Model $record): array
    {
        $data = parent::clean($input, $record);
        foreach ($data['items'] ?? [] as $i => $item) {
            $data['items'][$i] = [
                'uuid' => $item['uuid'] ?? (string) Str::uuid(),
                'batch_id' => self::resolve(CatchBatch::class, $item['batch_uuid'], "items.$i.batch_uuid"),
                'source_location_id' => self::resolve(Location::class, $item['source_location_uuid'], "items.$i.source_location_uuid"),
                'quantity_kg' => $item['quantity_kg'],
            ];
        }

        return $data;
    }

    protected function store(array $data, array $input): Model
    {
        $items = $data['items'];
        unset($data['items']);
        $data['delivery_code'] ??= 'DLV-'.$data['scheduled_at']->setTimezone('Asia/Manila')->format('ymd').'-'.strtoupper(Str::random(5));

        return $this->deliveries->create($data, $items);
    }

    protected function change(Model $record, array $data, array $input): Model
    {
        // Only lines the caller sent are changed. Existing lines arrive through present() otherwise.
        $items = array_key_exists('items', $input) ? $data['items'] : null;
        unset($data['items']);

        return $this->deliveries->update($record, $data, $items);
    }

    protected function actionDispatch(Delivery $delivery, array $input): Delivery
    {
        $data = Validator::make($input, ['dispatched_at' => self::pastDate(), ...self::itemRules()], $this->messages())->validate();

        return $this->deliveries->dispatch($delivery, CarbonImmutable::parse($data['dispatched_at'])->utc(), self::byUuid($data));
    }

    protected function actionDeliver(Delivery $delivery, array $input): Delivery
    {
        $data = Validator::make($input, [
            'delivered_at' => self::pastDate(),
            'received_by' => ['required', 'string', 'max:150'],
            ...self::itemRules(),
            'items.*.delivered_quantity_kg' => ['required', 'numeric', 'min:0', 'decimal:0,3'],
        ], $this->messages())->validate();

        return $this->deliveries->deliver($delivery, CarbonImmutable::parse($data['delivered_at'])->utc(), $data['received_by'], self::byUuid($data));
    }

    protected function actionCancel(Delivery $delivery, array $input): Delivery
    {
        $data = Validator::make($input, ['cancelled_at' => self::pastDate(), 'reason' => ['required', 'string', 'max:500'], ...self::itemRules()], $this->messages())->validate();

        return $this->deliveries->cancel($delivery, CarbonImmutable::parse($data['cancelled_at'])->utc(), $data['reason'], self::byUuid($data));
    }

    private static function itemRules(): array
    {
        return ['items' => ['sometimes', 'array'], 'items.*.uuid' => ['required', 'uuid'], 'items.*.movement_uuid' => ['nullable', 'uuid'], 'items.*.return_movement_uuid' => ['nullable', 'uuid']];
    }

    private static function byUuid(array $data): array
    {
        return collect($data['items'] ?? [])->keyBy('uuid')->all();
    }

    public function references(): array
    {
        return ['destination_location_uuid' => ['destination_location_id', 'destination', Location::class]];
    }

    public function dates(): array
    {
        return ['scheduled_at'];
    }

    public function fields(): array
    {
        return ['delivery_code', 'recipient_name', 'recipient_contact', 'vehicle', 'status', 'scheduled_at', 'dispatched_at', 'delivered_at', 'received_by', 'remarks'];
    }

    public function searchable(): array
    {
        return ['delivery_code', 'recipient_name'];
    }

    public function relations(): array
    {
        return [...parent::relations(), 'items' => fn ($q) => $q->with($this->items->relations())];
    }

    public function present(Model $record): array
    {
        return [...parent::present($record), 'items' => $record->items->map(fn ($item) => $this->items->present($item))->all()];
    }
}
