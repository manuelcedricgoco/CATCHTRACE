<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Services\Reports\ReportCatalog;
use Tests\Support\UsesTestDatabase;
use Tests\TestCase;
use ZipArchive;

class ReportTest extends TestCase
{
    use UsesTestDatabase;

    private function range(): string
    {
        return 'from='.now('Asia/Manila')->subDays(3)->format('Y-m-d').'&to='.now('Asia/Manila')->format('Y-m-d');
    }

    public function test_numbers_match_the_records(): void
    {
        $this->signIn(Role::Administrator);
        $store = $this->facility(500);
        $species = $this->species(['common_name' => 'Tulingan']);
        $this->batch(['quantity_kg' => 100.25, 'species_uuid' => $species->uuid], $store);
        $this->batch(['quantity_kg' => 50]);

        $report = $this->api('GET', 'reports/species-distribution?'.$this->range())->assertOk()->json();
        $this->assertEquals([['Species', 2], ['Most caught', 'Tulingan'], ['Total catch', '150.25 kg']], $report['summary']);
        $this->assertCount(1, $this->api('GET', 'reports/species-distribution?search=tuling&'.$this->range())->json('rows'));
        $this->assertCount(1, $this->api('GET', "reports/catch-volume?species={$species->uuid}&".$this->range())->json('rows'));
        $this->assertEquals(20.1, round((float) $this->api('GET', 'reports/storage-utilization?'.$this->range())->json('rows.0.used'), 1));
        $this->assertSame([], $this->api('GET', 'reports/catch-volume?from=2020-01-01&to=2020-01-02')->json('rows'));
    }

    public function test_every_report_opens_and_exports(): void
    {
        $this->signIn(Role::Administrator);
        $this->batch([], $this->facility());
        foreach (array_keys(ReportCatalog::all()) as $key) {
            $this->api('GET', "reports/$key?".$this->range())->assertOk()->assertJsonStructure(['title', 'columns', 'rows', 'summary']);
            $pdf = $this->api('GET', "reports/$key/export?format=pdf&".$this->range())->assertOk();
            $this->assertStringStartsWith('%PDF-', $pdf->getContent(), $key);
            $path = tempnam(sys_get_temp_dir(), 'x');
            file_put_contents($path, $this->api('GET', "reports/$key/export?format=xlsx&".$this->range())->assertOk()->getContent());
            $zip = new ZipArchive;
            $this->assertTrue($zip->open($path), $key);
            $this->assertNotFalse($zip->locateName('xl/worksheets/sheet1.xml'));
            $zip->close();
            unlink($path);
        }
    }

    public function test_access_and_input_are_checked(): void
    {
        $this->signIn(Role::Operator);
        $this->api('GET', 'reports')->assertOk()->assertJsonCount(9, 'data');
        $this->api('GET', 'reports/synchronization?'.$this->range())->assertForbidden();
        $this->api('GET', 'reports/nothing?'.$this->range())->assertNotFound();
        $this->api('GET', 'reports/catch-volume?from=2026-02-02&to=2026-01-01')->assertJsonValidationErrors('to');
        $this->signIn(Role::Inspector);
        $this->api('GET', 'reports')->assertOk()->assertJsonCount(0, 'data');
        $this->api('GET', 'reports/catch-volume?'.$this->range())->assertForbidden();
    }
}
