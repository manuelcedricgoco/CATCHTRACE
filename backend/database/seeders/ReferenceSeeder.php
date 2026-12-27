<?php

namespace Database\Seeders;

use App\Models\FishSpecies;
use App\Models\TemperatureThreshold;
use Illuminate\Database\Seeder;

/**
 * Starting reference data. An Administrator can change all of it in the app.
 *
 * Shelf life is the lowest number of days in ice that FAO Fisheries Technical Paper 348, table 6.7
 * lists for that kind of tropical fish. It is left empty where the table has no matching entry, and
 * the system default then applies.
 */
class ReferenceSeeder extends Seeder
{
    private const FDA = 'US FDA Fish and Fishery Products Hazards and Controls Guidance, ch. 7';

    private const CODEX = 'Codex CXC 52-2003, Code of Practice for Fish and Fishery Products';

    public function run(): void
    {
        // common name, local name, scientific name, histamine-forming, days in ice
        $species = [
            ['Yellowfin tuna', 'Bariles', 'Thunnus albacares', true, null],
            ['Skipjack tuna', 'Gulyasan', 'Katsuwonus pelamis', true, null],
            ['Frigate tuna', 'Tulingan', 'Auxis thazard', true, null],
            ['Spanish mackerel', 'Tanigue', 'Scomberomorus commerson', true, null],
            ['Indian mackerel', 'Alumahan', 'Rastrelliger kanagurta', true, 14],
            ['Shortfin scad', 'Galunggong', 'Decapterus macrosoma', true, null],
            ['Bigeye scad', 'Matangbaka', 'Selar crumenophthalmus', true, null],
            ['Mahi-mahi', 'Dorado', 'Coryphaena hippurus', true, null],
            ['Bali sardinella', 'Tamban', 'Sardinella lemuru', true, 9],
            ['Malabar snapper', 'Maya-maya', 'Lutjanus malabaricus', false, 10],
            ['Orange-spotted grouper', 'Lapu-lapu', 'Epinephelus coioides', false, 6],
        ];
        foreach ($species as [$common, $local, $scientific, $histamine, $days]) {
            $record = FishSpecies::firstOrCreate(['scientific_name' => $scientific], [
                'common_name' => $common, 'local_name' => $local, 'histamine_forming' => $histamine, 'ice_shelf_life_days' => $days, 'is_active' => true,
            ]);
            if ($histamine) {
                $this->threshold($record->id, 'fresh_chilled', 4.0, 4.4, self::FDA.' (4.4 °C); '.self::CODEX.' (4 °C)');
            }
        }
        $this->threshold(null, 'fresh_chilled', 4.0, null, self::CODEX.' (fresh product should not exceed 4 °C)');
        $this->threshold(null, 'frozen', -18.0, -15.0, self::CODEX.' (-18 °C or colder, 3 °C fluctuation in transport)');
    }

    private function threshold(?int $speciesId, string $condition, float $max, ?float $critical, string $source): void
    {
        TemperatureThreshold::firstOrCreate(['species_id' => $speciesId, 'product_condition' => $condition], [
            'max_celsius' => $max, 'critical_celsius' => $critical, 'source_reference' => $source, 'is_active' => true,
        ]);
    }
}
