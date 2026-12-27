<?php

namespace App\Services;

use App\Models\Setting;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

/** System settings with defaults, so a fresh install works before anyone saves anything. */
class SettingsService
{
    public const DEFAULTS = [
        'organization_name' => 'CATCHTRACE',
        'organization_address' => 'Mamburao, Occidental Mindoro',
        // Which engine produces risk assessments: rule_based or machine_learning.
        'risk_engine' => 'rule_based',
        'risk_moderate_from' => 30,
        'risk_high_from' => 60,
        // Lowest shelf life in ice listed for tropical marine fish, FAO Fisheries Technical Paper 348, table 6.7.
        'default_ice_shelf_life_days' => 6,
        // A temperature reading describes the product for at most this many hours.
        'reading_valid_hours' => 6,
    ];

    private ?array $cache = null;

    public function all(): array
    {
        return $this->cache ??= array_merge(self::DEFAULTS, Setting::whereIn('key', array_keys(self::DEFAULTS))->get()->mapWithKeys(fn (Setting $s) => [$s->key => $s->value['v'] ?? null])->all());
    }

    /** Tells devices which database they are talking to, so records of two installations never mix. */
    public function installationId(): string
    {
        return Setting::firstOrCreate(['key' => 'installation_id'], ['value' => ['v' => (string) Str::uuid()]])->value['v'];
    }

    public function renewInstallationId(): void
    {
        Setting::updateOrCreate(['key' => 'installation_id'], ['value' => ['v' => (string) Str::uuid()]]);
    }

    public function get(string $key): mixed
    {
        return $this->all()[$key] ?? null;
    }

    public function update(array $input): array
    {
        $data = Validator::make($input, [
            'organization_name' => ['sometimes', 'required', 'string', 'max:120'],
            'organization_address' => ['sometimes', 'nullable', 'string', 'max:200'],
            'risk_engine' => ['sometimes', 'in:rule_based,machine_learning'],
            'risk_moderate_from' => ['sometimes', 'integer', 'between:5,90'],
            'risk_high_from' => ['sometimes', 'integer', 'between:10,100'],
            'default_ice_shelf_life_days' => ['sometimes', 'numeric', 'between:1,40'],
            'reading_valid_hours' => ['sometimes', 'numeric', 'between:1,48'],
        ])->after(function ($validator) use ($input) {
            $merged = array_merge($this->all(), $input);
            if ((float) $merged['risk_high_from'] <= (float) $merged['risk_moderate_from']) {
                $validator->errors()->add('risk_high_from', 'High risk must start above moderate risk.');
            }
        })->validate();

        $before = array_intersect_key($this->all(), $data);
        foreach ($data as $key => $value) {
            Setting::updateOrCreate(['key' => $key], ['value' => ['v' => $value], 'updated_by' => auth()->id()]);
        }
        $this->cache = null;
        AuditService::write('settings_updated', 'Updated system settings', 'settings', null, $before, $data);

        return $this->all();
    }
}
