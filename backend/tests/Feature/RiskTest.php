<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\CatchBatch;
use App\Models\Inspection;
use App\Models\RiskPrediction;
use App\Models\Setting;
use App\Services\Risk\RiskFeatureBuilder;
use Carbon\CarbonImmutable;
use Tests\Support\UsesTestDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class RiskTest extends TestCase
{
    use UsesTestDatabase;

    private function read(array $batch, float $celsius, float $hoursAgo): void
    {
        $this->api('POST', 'temperature_logs', ['batch_uuid' => $batch['uuid'], 'celsius' => $celsius, 'measurement_point' => 'product_core', 'method' => 'manual', 'measured_at' => now()->subMinutes((int) ($hoursAgo * 60))->toIso8601String()])->assertCreated();
    }

    private function latest(array $batch): array
    {
        return $this->api('POST', "catch_batches/{$batch['uuid']}/risk")->assertCreated()->json();
    }

    public function test_the_spoilage_rate_matches_the_published_model(): void
    {
        $this->assertEqualsWithDelta(1.0, RiskFeatureBuilder::spoilageRate(0), 1e-9);
        // FAO TP 348: tropical fish at 20-30 °C spoils about 25 times faster than at 0 °C.
        $this->assertEqualsWithDelta(24.5, (RiskFeatureBuilder::spoilageRate(20) + RiskFeatureBuilder::spoilageRate(30)) / 2, 1.0);
    }

    public function test_cold_fish_is_low_risk_and_warm_fish_is_high_risk(): void
    {
        $this->signIn(Role::Operator);
        $species = $this->species(['histamine_forming' => true])->uuid;
        $cold = $this->batch(['species_uuid' => $species]);
        $warm = $this->batch(['species_uuid' => $species]);
        foreach ([5.5, 3, 1] as $hour) {
            $this->read($cold, 1.0, $hour);
            $this->read($warm, 28.0, $hour);
        }
        $good = $this->latest($cold);
        $bad = $this->latest($warm);
        $this->assertSame(['low', 'rule_based', 'rules-1.0.0', null], [$good['risk_level'], $good['engine'], $good['model_version'], $good['probability']]);
        $this->assertSame('high', $bad['risk_level']);
        $this->assertEquals(['shelf_life' => 70, 'histamine' => 70], array_slice(array_column($bad['factors'], 'points', 'key'), 0, 2));
        $this->assertEqualsWithDelta(5.5, $bad['inputs']['hours_above_histamine_limit'], 0.1);
    }

    public function test_missing_readings_raise_caution_and_are_not_invented(): void
    {
        $this->signIn(Role::Operator);
        $result = $this->latest($this->batch(['caught_at' => now()->subHours(20)->toIso8601String()]));
        $this->assertSame('moderate', $result['risk_level']);
        $this->assertSame([0, null, 0], [$result['inputs']['reading_count'], $result['inputs']['mean_celsius'], $result['data_completeness']]);
        $this->assertSame('monitoring_gap', $result['factors'][0]['key']);
    }

    public function test_history_is_kept_and_the_hourly_job_stores_only_changes(): void
    {
        $this->signIn(Role::Operator);
        $batch = $this->batch();
        $this->latest($batch);
        $id = CatchBatch::where('uuid', $batch['uuid'])->value('id');
        $this->assertSame(2, RiskPrediction::where('batch_id', $id)->count());
        $this->artisan('catchtrace:assess-risk')->assertSuccessful();
        $this->assertSame(2, RiskPrediction::where('batch_id', $id)->count());
        $this->travel(4)->days();
        $this->artisan('catchtrace:assess-risk')->assertSuccessful();
        $this->assertSame(3, RiskPrediction::where('batch_id', $id)->count());
    }

    public function test_features_never_see_the_label_or_anything_later(): void
    {
        $this->signIn(Role::Administrator);
        $batch = $this->batch(['caught_at' => now()->subHours(30)->toIso8601String()]);
        $this->read($batch, 2, 28);
        $this->read($batch, 30, 1);
        $uuid = $this->api('POST', 'inspections', ['batch_uuid' => $batch['uuid'], 'inspected_at' => now()->subHours(20)->toIso8601String(), 'grade' => 'good'])->json('uuid');
        $inspection = Inspection::where('uuid', $uuid)->first();
        $f = app(RiskFeatureBuilder::class)->build($inspection->batch, CarbonImmutable::parse($inspection->inspected_at), $inspection->id);
        $this->assertSame([null, 1, 2.0], [$f['last_inspection_grade'], $f['reading_count'], (float) $f['max_celsius']]);
        $this->assertEqualsWithDelta(10, $f['hours_since_catch'], 0.1);
    }

    public function test_only_verified_inspections_are_exported_for_training(): void
    {
        $this->signIn(Role::Administrator);
        $batch = $this->batch();
        $input = ['batch_uuid' => $batch['uuid'], 'inspected_at' => now()->toIso8601String(), 'grade' => 'acceptable'];
        $uuid = $this->api('POST', 'inspections', $input)->json('uuid');
        $this->api('POST', 'inspections', $input)->assertCreated();
        $this->api('POST', "inspections/$uuid/verify", ['verified' => true])->assertOk();
        $path = 'storage/framework/testing/training-'.getmypid().'.csv';
        $this->artisan('catchtrace:export-training-data', ['path' => $path])->assertSuccessful();
        $lines = array_filter(explode("\n", file_get_contents(base_path($path))));
        unlink(base_path($path));
        $this->assertCount(2, $lines);
        $this->assertStringEndsWith('rules_level,label', trim($lines[0]));
        $this->assertStringEndsWith('moderate', trim($lines[1]));
    }

    public function test_demonstration_records_are_never_exported_for_training(): void
    {
        Setting::create(['key' => 'demo_data', 'value' => ['v' => true]]);
        $path = 'storage/framework/testing/demo-'.getmypid().'.csv';
        $this->artisan('catchtrace:export-training-data', ['path' => $path])->assertFailed();
        $this->assertFileDoesNotExist(base_path($path));
    }

    public function test_the_model_is_used_only_when_ready_and_rules_take_over_on_failure(): void
    {
        $this->signIn(Role::Administrator);
        $batch = $this->batch();
        Http::fake(['*/status' => Http::sequence()->push(['ready' => false, 'reason' => 'No approved model.'])->push(['ready' => false, 'reason' => 'No approved model.'])->push(['ready' => true]), '*/predict' => Http::sequence()->push(['risk_level' => 'moderate', 'model_version' => 'rf-test', 'probabilities' => ['low' => 0.2, 'moderate' => 0.7, 'high' => 0.1], 'factors' => []])->push('broken', 500)]);
        $this->api('PUT', 'settings', ['risk_engine' => 'machine_learning'])->assertJsonValidationErrors('risk_engine');
        $this->api('PUT', 'settings', ['risk_engine' => 'machine_learning'])->assertOk();
        $this->app->forgetScopedInstances();
        $ml = $this->latest($batch);
        $this->assertSame(['machine_learning', 'rf-test', 0.7], [$ml['engine'], $ml['model_version'], $ml['probability']]);
        $this->assertSame('rule_based', $this->latest($batch)['engine']);
    }
}
