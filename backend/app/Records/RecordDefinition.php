<?php

namespace App\Records;

use App\Enums\Role;
use App\Exceptions\DomainRuleException;
use App\Models\User;
use App\Services\RiskQueue;
use App\Support\WriteGate;
use Carbon\CarbonImmutable;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Describes one kind of record: who may change it, what is valid and how it is stored.
 *
 * The REST controllers and the offline sync both go through this class, so a rule written here
 * applies no matter how a change arrives. Records refer to each other by UUID outside the
 * database, because a device creates related records before it knows any server ID.
 */
abstract class RecordDefinition
{
    /** @return class-string<Model> */
    abstract public function model(): string;

    /** @return array<string, mixed> validation rules, keyed by API field */
    abstract public function rules(?Model $record): array;

    /** Public name of the record type, also the table name. */
    public function entity(): string
    {
        return (new ($this->model()))->getTable();
    }

    /** Role lists per action. An action that is missing here is not allowed for anyone. @return array<string, list<Role>> */
    public function permissions(): array
    {
        return [];
    }

    /** @return array<string, array{0: string, 1: string, 2: class-string<Model>}> API field => [column, relation, model] */
    public function references(): array
    {
        return [];
    }

    /** @return list<string> date-time fields, always exchanged in UTC */
    public function dates(): array
    {
        return [];
    }

    /** @return list<string> plain columns included in responses */
    abstract public function fields(): array;

    /** @return list<string> */
    public function searchable(): array
    {
        return [];
    }

    /** Relations that block deletion, with the wording shown to the user. @return array<string, string> */
    public function dependents(): array
    {
        return [];
    }

    public function authorize(string $action, User $user): void
    {
        if (! $user->hasRole(...($this->permissions()[$action] ?? []))) {
            throw new AuthorizationException('Your role does not allow this action.');
        }
    }

    final public function create(array $input, ?string $deviceId = null): Model
    {
        $data = $this->clean($input, null);

        return WriteGate::run(function () use ($data, $input, $deviceId) {
            $extra = array_filter(['uuid' => $input['uuid'] ?? null, 'device_id' => $deviceId]);

            return $this->store([...$data, ...$extra], $input);
        });
    }

    final public function update(Model $record, array $input): Model
    {
        return WriteGate::run(function () use ($record, $input) {
            $record->refresh();
            $data = $this->clean([...$this->present($record), ...$input], $record);

            return $this->change($record, $data, $input);
        });
    }

    final public function delete(Model $record): void
    {
        WriteGate::run(function () use ($record) {
            $record->refresh();
            foreach ($this->dependents() as $relation => $label) {
                if ($record->{$relation}()->exists()) {
                    throw new DomainRuleException('in_use', "This record is used by {$label}, so it cannot be deleted. Set it to inactive instead.");
                }
            }
            $this->remove($record);
        });
    }

    /** Runs a named step such as "dispatch" on a record. */
    final public function perform(string $action, Model $record, array $input): Model
    {
        return WriteGate::run(function () use ($action, $record, $input) {
            $record->refresh();

            return $this->{'action'.ucfirst($action)}($record, $input);
        });
    }

    protected function store(array $data, array $input): Model
    {
        $this->check($data, null);

        return $this->model()::create($data);
    }

    protected function change(Model $record, array $data, array $input): Model
    {
        $this->check($data, $record);
        $record->update($data);

        return $record;
    }

    protected function remove(Model $record): void
    {
        $record->delete();
    }

    /** Rules that need other records. Runs inside the write lock. */
    protected function check(array $data, ?Model $record): void {}

    /** Validates input, turns UUID references into keys and dates into UTC. */
    protected function clean(array $input, ?Model $record): array
    {
        $input = array_map(fn ($v) => is_string($v) ? (trim($v) === '' ? null : trim($v)) : $v, $input);
        $uuidRules = $record ? [] : ['uuid' => ['sometimes', 'uuid', Rule::unique($this->entity(), 'uuid')]];
        $data = Validator::make($input, [...$uuidRules, ...$this->rules($record)], $this->messages(), $this->attributes())->validate();
        unset($data['uuid']);

        foreach ($this->references() as $field => [$column, , $model]) {
            if (! array_key_exists($field, $data)) {
                continue;
            }
            $data[$column] = $data[$field] === null ? null : self::resolve($model, $data[$field], $field);
            unset($data[$field]);
        }
        foreach ($this->dates() as $field) {
            if (! empty($data[$field])) {
                $data[$field] = CarbonImmutable::parse($data[$field])->utc();
            }
        }

        return $data;
    }

    public static function resolve(string $model, string $uuid, string $field): int
    {
        return $model::where('uuid', $uuid)->value('id')
            ?? throw ValidationException::withMessages([$field => 'The selected record was not found. It may not be synchronized yet.']);
    }

    protected function messages(): array
    {
        return ['before_or_equal' => 'The :attribute cannot be in the future.'];
    }

    protected function attributes(): array
    {
        $fields = array_keys($this->rules(null));

        return array_combine($fields, array_map(fn ($f) => str_replace(['_uuid', '_at', '_', '.*'], ['', ' time', ' ', ''], $f), $fields));
    }

    /** Times may run slightly ahead of the server clock, never further. */
    protected static function pastDate(): array
    {
        return ['required', 'date', 'after:2000-01-01', 'before_or_equal:'.now()->addMinutes(10)->toIso8601String()];
    }

    public function query(): Builder
    {
        return $this->model()::query()->with($this->relations());
    }

    /** @return array<string, mixed> eager loads that make reference UUIDs available, deleted ones included */
    public function relations(): array
    {
        $relations = ['creator:id,uuid'];
        foreach ($this->references() as [, $relation]) {
            $relations[$relation] = fn ($q) => $q->withTrashed()->select('id', 'uuid');
        }

        return $relations;
    }

    public function present(Model $record): array
    {
        $out = ['id' => $record->id, 'uuid' => $record->uuid, 'version' => (int) $record->version];
        foreach ($this->references() as $field => [$column, $relation, $model]) {
            $out[$field] = $record->{$column} === null ? null : ($record->relationLoaded($relation) && $record->{$relation}?->id === $record->{$column}
                ? $record->{$relation}->uuid
                : $model::withTrashed()->whereKey($record->{$column})->value('uuid'));
        }
        foreach ($this->fields() as $field) {
            $value = $record->{$field};
            $out[$field] = $value instanceof \DateTimeInterface ? $value->format('Y-m-d\TH:i:s\Z') : $value;
        }

        return [...$out,
            'device_id' => $record->device_id,
            'created_by_uuid' => $record->created_by ? $record->creator?->uuid : null,
            'created_at' => $record->created_at?->format('Y-m-d\TH:i:s\Z'),
            'updated_at' => $record->updated_at?->format('Y-m-d\TH:i:s\Z'),
            'deleted_at' => $record->deleted_at?->format('Y-m-d\TH:i:s\Z'),
        ];
    }

    protected function assess(?int $batchId): void
    {
        app(RiskQueue::class)->add($batchId);
    }
}
