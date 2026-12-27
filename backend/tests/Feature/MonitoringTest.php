<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\TemperatureThreshold;
use Database\Seeders\ReferenceSeeder;
use Tests\Support\UsesTestDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class MonitoringTest extends TestCase
{
    use UsesTestDatabase;

    private function threshold(string $condition, float $max, ?float $critical = null, ?int $species = null): void
    {
        TemperatureThreshold::create(['species_id' => $species, 'product_condition' => $condition, 'max_celsius' => $max, 'critical_celsius' => $critical, 'source_reference' => 'Test source']);
    }

    private function reading(array $data): \Illuminate\Testing\TestResponse
    {
        return $this->api('POST', 'temperature_logs', ['celsius' => 3, 'measurement_point' => 'product_core', 'method' => 'manual', 'measured_at' => now()->subHour()->toIso8601String(), ...$data]);
    }

    public function test_the_reference_depends_on_species_and_condition(): void
    {
        $this->signIn(Role::Operator);
        $tuna = $this->species();
        $this->threshold('fresh_chilled', 4);
        $this->threshold('fresh_chilled', 4, 4.4, $tuna->id);
        $this->threshold('frozen', -18, -15);
        $fresh = $this->batch(['species_uuid' => $tuna->uuid]);
        $other = $this->batch();
        $frozen = $this->batch(['product_condition' => 'frozen']);

        $this->reading(['batch_uuid' => $fresh['uuid'], 'celsius' => 5])->assertCreated()->assertJsonPath('evaluation', 'critical')->assertJsonPath('threshold_max', 4)->assertJsonPath('celsius', 5);
        $this->reading(['batch_uuid' => $other['uuid'], 'celsius' => 5])->assertJsonPath('evaluation', 'warning');
        $this->reading(['batch_uuid' => $frozen['uuid'], 'celsius' => 3])->assertJsonPath('evaluation', 'critical');
        $this->reading(['batch_uuid' => $frozen['uuid'], 'celsius' => -19])->assertJsonPath('evaluation', 'within');
        $this->reading(['facility_uuid' => $this->facility(100, 'freezer')->uuid, 'celsius' => -16])->assertJsonPath('evaluation', 'warning');
    }

    public function test_without_a_reference_no_warning_is_invented(): void
    {
        $this->signIn(Role::Operator);
        $this->reading(['batch_uuid' => $this->batch()['uuid'], 'celsius' => 25])->assertCreated()->assertJsonPath('evaluation', 'no_reference')->assertJsonPath('threshold_max', null);
    }

    public function test_readings_need_a_subject_a_time_and_a_named_sensor(): void
    {
        $this->signIn(Role::Inspector);
        $this->reading([])->assertJsonValidationErrors('batch_uuid');
        $facility = $this->facility()->uuid;
        $this->reading(['facility_uuid' => $facility, 'method' => 'sensor'])->assertJsonValidationErrors('instrument');
        $this->reading(['facility_uuid' => $facility, 'measured_at' => now()->addHours(2)->toIso8601String()])->assertJsonValidationErrors('measured_at');
        $this->reading(['facility_uuid' => $facility, 'celsius' => 200])->assertJsonValidationErrors('celsius');
        $this->reading(['facility_uuid' => $facility])->assertCreated();
    }

    public function test_inspection_roles_and_verification(): void
    {
        $this->signIn(Role::Operator);
        $batch = $this->batch();
        $input = ['batch_uuid' => $batch['uuid'], 'inspected_at' => now()->toIso8601String(), 'grade' => 'good', 'latitude' => 13.22, 'longitude' => 120.59];
        $this->api('POST', 'inspections', $input)->assertForbidden();
        $this->signIn(Role::Inspector);
        $this->api('POST', 'inspections', [...$input, 'grade' => 'poor'])->assertJsonValidationErrors('remarks');
        $this->api('POST', 'inspections', [...$input, 'latitude' => 95])->assertJsonValidationErrors('latitude');
        $uuid = $this->api('POST', 'inspections', $input)->assertCreated()->assertJsonPath('verified_at', null)->json('uuid');
        $this->api('POST', "inspections/$uuid/verify", ['verified' => true])->assertForbidden();
        $this->signIn(Role::Administrator);
        $this->assertNotNull($this->api('POST', "inspections/$uuid/verify", ['verified' => true])->assertOk()->json('verified_at'));
    }

    public function test_coordinates_are_validated(): void
    {
        $this->signIn(Role::Inspector);
        $input = ['name' => 'Spot', 'type' => 'catch_area', 'latitude' => 13.2, 'longitude' => 120.5];
        foreach ([['latitude', 90.1], ['latitude', -91], ['longitude', 181], ['longitude', 'east'], ['latitude', null]] as [$field, $bad]) {
            $this->api('POST', 'locations', [...$input, $field => $bad])->assertJsonValidationErrors($field);
        }
        $this->api('POST', 'locations', [...$input, 'latitude' => 0, 'longitude' => 0])->assertJsonValidationErrors('latitude');
        $this->api('POST', 'locations', $input)->assertCreated()->assertJsonPath('latitude', 13.2);
        $this->api('POST', 'locations', $input)->assertJsonValidationErrors('name');
        $this->api('GET', 'locations?type=catch_area')->assertOk()->assertJsonCount(1, 'data');
    }

    public function test_photo_upload_is_private_checked_and_repeatable(): void
    {
        Storage::fake('local');
        $this->signIn(Role::Inspector);
        $this->signIn(Role::Operator);
        $batch = $this->batch();
        $this->signIn(Role::Inspector);
        $inspection = $this->api('POST', 'inspections', ['batch_uuid' => $batch['uuid'], 'inspected_at' => now()->toIso8601String(), 'grade' => 'good'])->json('uuid');
        $photo = UploadedFile::fake()->image('../../evil.php.jpg', 40, 30);
        $input = ['uuid' => fake()->uuid(), 'subject_type' => 'inspections', 'subject_uuid' => $inspection, 'captured_at' => now()->toIso8601String()];
        $send = fn (array $extra) => $this->post('/api/v1/attachments', [...$input, ...$extra], ['Accept' => 'application/json']);

        $send(['file' => UploadedFile::fake()->createWithContent('fake.jpg', '<?php echo 1;')])->assertUnprocessable();
        $send(['file' => $photo])->assertCreated();
        $send(['file' => $photo])->assertOk();
        $send(['file' => UploadedFile::fake()->image('b.jpg', 50, 50)])->assertStatus(409);
        $this->assertCount(1, Storage::disk('local')->allFiles());
        $this->assertStringNotContainsString('evil', Storage::disk('local')->allFiles()[0]);
        $this->get("/api/v1/attachments/{$input['uuid']}/file")->assertOk()->assertHeader('Content-Type', 'image/jpeg');
        $this->app['auth']->forgetGuards();
        $this->flushHeaders()->getJson("/api/v1/attachments/{$input['uuid']}/file")->assertUnauthorized();
    }

    public function test_species_are_unique_and_references_need_a_source(): void
    {
        $this->seed(ReferenceSeeder::class);
        $this->signIn(Role::Administrator);
        $this->api('POST', 'fish_species', ['common_name' => 'Another tuna', 'scientific_name' => 'THUNNUS  albacares'])->assertJsonValidationErrors('scientific_name');
        $this->api('POST', 'fish_species', ['common_name' => 'yellowfin TUNA', 'scientific_name' => 'Thunnus obesus'])->assertJsonValidationErrors('common_name');
        $this->api('POST', 'temperature_thresholds', ['product_condition' => 'frozen', 'max_celsius' => -18])->assertJsonValidationErrors('source_reference');
        $this->api('POST', 'temperature_thresholds', ['product_condition' => 'frozen', 'max_celsius' => -18, 'source_reference' => 'x'])->assertJsonValidationErrors('product_condition');
        $this->signIn(Role::Operator);
        $this->api('POST', 'fish_species', ['common_name' => 'N', 'scientific_name' => 'Nus nus'])->assertForbidden();
    }
}
