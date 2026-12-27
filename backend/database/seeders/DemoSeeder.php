<?php

namespace Database\Seeders;

use App\Enums\Role;
use App\Models\CatchBatch;
use App\Models\FishSpecies;
use App\Models\Location;
use App\Models\Setting;
use App\Models\User;
use App\Records\RecordRegistry;
use App\Services\AccountService;
use App\Services\RiskQueue;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Invented records for trying the system out. Never real data and never training data: demo
 * inspections are left unverified, and people, boats and coordinates are made up or approximate.
 *
 * Run with: php artisan db:seed --class=DemoSeeder
 */
class DemoSeeder extends Seeder
{
    /** Local demo sign-in for all three accounts. */
    public const PASSWORD = 'Mamburao-demo-2026';

    private const NOTE = 'Demonstration data';

    private RecordRegistry $records;

    public function run(): void
    {
        if (app()->isProduction()) {
            throw new RuntimeException('Demo data must not be added to a production database.');
        }
        if (User::exists() || CatchBatch::exists()) {
            throw new RuntimeException('The database already has accounts or batches. Demo data needs a fresh database.');
        }
        // One commit for everything: much faster, and a failure leaves nothing half-loaded.
        DB::transaction(fn () => $this->load());
        app(RiskQueue::class)->flush();
        auth()->forgetUser();
    }

    private function load(): void
    {
        $this->call(ReferenceSeeder::class);
        $this->records = app(RecordRegistry::class);
        mt_srand(2026);
        // Blocks the training export for good, and labels every report made from these records.
        Setting::updateOrCreate(['key' => 'demo_data'], ['value' => ['v' => true]]);
        Setting::updateOrCreate(['key' => 'organization_name'], ['value' => ['v' => 'CATCHTRACE demonstration data']]);

        $accounts = app(AccountService::class);
        $make = fn (string $name, string $email, Role $role) => $accounts->create(['name' => $name, 'email' => $email, 'password' => self::PASSWORD, 'role' => $role->value]);
        $admin = $make('Demo Administrator', 'admin@catchtrace.test', Role::Administrator);
        $operator = $make('Demo Operator', 'operator@catchtrace.test', Role::Operator);
        $inspector = $make('Demo Inspector', 'inspector@catchtrace.test', Role::Inspector);

        auth()->setUser($admin);
        $place = fn (string $name, string $type, float $lat, float $lng) => $this->add('locations', ['name' => $name, 'type' => $type, 'latitude' => $lat, 'longitude' => $lng, 'address' => 'Mamburao, Occidental Mindoro', 'remarks' => self::NOTE.'. Approximate position.']);
        $areas = [$place('Mamburao Bay', 'catch_area', 13.2105, 120.5570), $place('Tayamaan Offshore', 'catch_area', 13.2660, 120.5180), $place('Mindoro Strait North', 'catch_area', 13.1500, 120.4300)];
        $landings = [$place('Mamburao Fish Landing', 'landing_site', 13.2236, 120.5925), $place('Tayamaan Landing', 'landing_site', 13.2475, 120.5735)];
        $stores = [$place('Poblacion Cold Room', 'storage', 13.2250, 120.5968), $place('Tayamaan Ice Storage', 'storage', 13.2468, 120.5760), $place('Balansay Freezer', 'storage', 13.2145, 120.6015)];
        $buyers = [$place('Mamburao Public Market', 'delivery_destination', 13.2229, 120.5955), $place('Abra de Ilog Buyer', 'delivery_destination', 13.4440, 120.7260), $place('Sablayan Market', 'delivery_destination', 12.8370, 120.7690)];
        $facility = fn (Model $at, string $code, string $type, int $kg) => $this->add('storage_facilities', ['code' => $code, 'name' => $at->name, 'location_uuid' => $at->uuid, 'storage_type' => $type, 'capacity_kg' => $kg, 'remarks' => self::NOTE]);
        $facilities = [$facility($stores[0], 'CR-01', 'cold_room', 3000), $facility($stores[1], 'IB-01', 'ice_box', 1200), $facility($stores[2], 'FZ-01', 'freezer', 2000)];

        auth()->setUser($operator);
        $fishers = [];
        foreach ([['Amihan Fisherfolk Group', 'cooperative'], ['R. Dela Peña', 'individual'], ['Bayanihan Fishers Cooperative', 'cooperative'], ['L. Marasigan', 'individual'], ['Habagat Marine Trading', 'company']] as $i => [$name, $type]) {
            $fisher = $this->add('operators', ['name' => $name, 'operator_type' => $type, 'registration_number' => sprintf('DEMO-OP-%03d', $i + 1), 'address' => 'Mamburao, Occidental Mindoro', 'remarks' => self::NOTE]);
            $boat = $this->add('vessels', ['operator_uuid' => $fisher->uuid, 'name' => ['Amihan I', 'Bituin', 'Bayanihan II', 'Marikit', 'Habagat Star'][$i], 'registration_number' => sprintf('DEMO-VS-%03d', $i + 1), 'vessel_type' => $type === 'company' ? 'commercial' : 'motorized', 'fishing_gear' => ['Handline', 'Gill net', 'Ring net', 'Handline', 'Purse seine'][$i], 'gross_tonnage' => [2.4, 1.8, 2.9, 1.5, 12.5][$i], 'remarks' => self::NOTE]);
            $fishers[] = [$fisher, $boat];
        }

        $species = FishSpecies::orderBy('id')->get();
        $now = CarbonImmutable::now()->startOfHour();
        auth()->setUser($inspector);
        $this->facilityReadings($facilities, $now);
        // Days ago for each batch. Recent ones stay active, older ones were delivered.
        foreach ([27, 25, 24, 22, 20, 19, 17, 16, 14, 13, 11, 10, 8, 7, 6, 5, 4, 3, 2, 2, 1, 1, 0, 0] as $n => $daysAgo) {
            $caught = $daysAgo === 0 ? $now->subHours(4 + $n % 3) : $now->setTimezone('Asia/Manila')->subDays($daysAgo)->setTime(3 + $n % 3, 15)->utc();
            [$fisher, $boat] = $fishers[$n % 5];
            $kind = $species[($n * 3) % $species->count()];
            $frozen = $n % 9 === 5;
            $kg = 60 + mt_rand(0, 34) * 10;
            $landing = $landings[$n % 2];
            $store = $frozen ? 2 : $n % 2;

            auth()->setUser($operator);
            $batch = $this->add('catch_batches', ['species_uuid' => $kind->uuid, 'operator_uuid' => $fisher->uuid, 'vessel_uuid' => $boat->uuid, 'caught_at' => $caught, 'quantity_kg' => $kg, 'origin_location_uuid' => $areas[$n % 3]->uuid, 'landing_location_uuid' => $landing->uuid, 'product_condition' => $frozen ? 'frozen' : 'fresh_chilled', 'remarks' => self::NOTE]);
            if ($n === 23) {
                continue; // Still at sea.
            }
            $move = fn (string $type, Location $from, Location $to, CarbonImmutable $at, float $q) => $this->add('batch_movements', ['batch_uuid' => $batch->uuid, 'type' => $type, 'source_location_uuid' => $from->uuid, 'destination_location_uuid' => $to->uuid, 'quantity_kg' => $q, 'moved_at' => $at]);
            $move('landing', $areas[$n % 3], $landing, $caught->addHours(2), $kg);
            $this->add('handling_logs', ['batch_uuid' => $batch->uuid, 'activity' => 'icing', 'condition' => $n % 8 === 3 ? 'needs_attention' : 'satisfactory', 'handled_at' => $caught->addHours(2)->addMinutes(20), 'location_uuid' => $landing->uuid, 'remarks' => $n % 8 === 3 ? 'Not enough ice on arrival.' : null]);
            if ($n === 22) {
                continue; // Landed, waiting for storage.
            }
            $stored = $caught->addHours(3);
            $move('storage', $landing, $stores[$store], $stored, $kg);

            auth()->setUser($inspector);
            $end = $daysAgo > 5 ? $stored->addDays(2) : $now;
            for ($at = $stored->addMinutes(30), $k = 0; $at->lt($end) && $k < 14; $at = $at->addHours(6), $k++) {
                $spike = $n % 7 === 4 && $k > 1 && $k < 5;
                $c = $frozen ? -19.5 + mt_rand(0, 12) / 10 : ($spike ? 7.5 + mt_rand(0, 20) / 10 : 1.2 + mt_rand(0, 22) / 10);
                $this->add('temperature_logs', ['batch_uuid' => $batch->uuid, 'facility_uuid' => $facilities[$store]->uuid, 'celsius' => round($c, 1), 'measurement_point' => 'product_core', 'method' => 'manual', 'instrument' => 'Probe thermometer', 'measured_at' => $at]);
            }
            if ($n % 5 !== 1 && $stored->addHours(8)->lt($now)) {
                $grade = ['good', 'good', 'acceptable', 'good', 'poor'][$n % 5];
                $this->add('inspections', ['batch_uuid' => $batch->uuid, 'inspected_at' => $stored->addHours(8), 'grade' => $grade, 'odor' => $grade === 'poor' ? 'deteriorated' : 'fresh', 'eyes' => $grade === 'good' ? 'fresh' : 'slightly_changed', 'gills' => $grade === 'good' ? 'fresh' : 'slightly_changed', 'texture' => 'fresh', 'latitude' => $stores[$store]->latitude, 'longitude' => $stores[$store]->longitude, 'remarks' => $grade === 'poor' ? 'Off odor near the gills.' : null]);
            }

            auth()->setUser($operator);
            if ($daysAgo > 1) {
                $all = $daysAgo > 5;
                $q = $all ? $kg : round($kg / 2);
                $left = min($end->subMinutes(90), $stored->addDays(2));
                $delivery = $this->add('deliveries', ['recipient_name' => ['Aling Nena Fish Stall', 'JM Seafood Trading', 'Sablayan Fresh Catch'][$n % 3], 'destination_location_uuid' => $buyers[$n % 3]->uuid, 'vehicle' => 'Insulated van', 'scheduled_at' => $left, 'remarks' => self::NOTE, 'items' => [['batch_uuid' => $batch->uuid, 'source_location_uuid' => $stores[$store]->uuid, 'quantity_kg' => $q]]]);
                if ($daysAgo === 2) {
                    continue; // Scheduled only.
                }
                $this->records->get('deliveries')->perform('dispatch', $delivery, ['dispatched_at' => $left]);
                if ($daysAgo === 3) {
                    continue; // On the road.
                }
                $item = $delivery->items()->first();
                $this->records->get('deliveries')->perform('deliver', $delivery, ['delivered_at' => $left->addHour(), 'received_by' => 'Demo Recipient', 'items' => [['uuid' => $item->uuid, 'delivered_quantity_kg' => $n % 6 === 2 ? $q - 10 : $q]]]);
            }
        }
    }

    /** Twice-daily air readings for each storage facility over the last three days. */
    private function facilityReadings(array $facilities, CarbonImmutable $now): void
    {
        foreach ([[2.1, 2.6, 3.0, 2.4, 2.8, 2.5], [2.9, 3.3, 3.8, 5.2, 3.6, 3.1], [-19.4, -18.9, -19.8, -19.1, -18.6, -19.2]] as $i => $readings) {
            foreach ($readings as $k => $celsius) {
                $this->add('temperature_logs', ['facility_uuid' => $facilities[$i]->uuid, 'celsius' => $celsius, 'measurement_point' => 'storage_air', 'method' => 'manual', 'instrument' => 'Wall thermometer', 'measured_at' => $now->subHours(63 - $k * 12)]);
            }
        }
    }

    private function add(string $entity, array $data): Model
    {
        $data = array_map(fn ($v) => $v instanceof CarbonImmutable ? $v->toIso8601String() : $v, $data);

        return $this->records->get($entity)->create(array_filter($data, fn ($v) => $v !== null), 'demo-seeder');
    }
}
