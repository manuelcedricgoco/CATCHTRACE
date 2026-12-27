<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Tests\TestCase;

/** Keeps docs/ true. A new column, route or error code has to be described before the tests pass. */
class DocumentationTest extends TestCase
{
    private const FRAMEWORK = ['cache', 'cache_locks', 'jobs', 'job_batches', 'failed_jobs', 'migrations', 'personal_access_tokens', 'test_schema'];

    private const SHARED = ['id', 'uuid', 'version', 'sync_seq', 'device_id', 'created_by', 'created_at', 'updated_at', 'deleted_at'];

    public function test_the_data_dictionary_describes_exactly_the_columns_that_exist(): void
    {
        preg_match_all('/^### `(\w+)`\n(.*?)(?=^##|\z)/ms', $this->doc('DATA_DICTIONARY.md'), $sections, PREG_SET_ORDER);
        $documented = [];
        foreach ($sections as [, $table, $text]) {
            preg_match_all('/^\| `(\w+)` \|/m', $text, $names);
            $documented[$table] = $names[1];
        }
        $actual = [];
        foreach (DB::select('select table_name as t, column_name as c from information_schema.columns where table_schema = database() order by table_name, ordinal_position') as $row) {
            if (! in_array($row->t, self::FRAMEWORK, true)) {
                $actual[$row->t][] = $row->c;
            }
        }
        // Tables with all shared columns refer to one common list instead of repeating it.
        foreach ($actual as $table => $columns) {
            if (array_diff(self::SHARED, $columns) === []) {
                $actual[$table] = array_values(array_diff($columns, self::SHARED));
            }
        }
        ksort($documented);
        ksort($actual);

        $this->assertSame($actual, $documented);
    }

    public function test_the_api_reference_lists_every_route(): void
    {
        $doc = $this->doc('API.md');
        $missing = collect(Route::getRoutes()->getRoutes())
            ->filter(fn ($route) => str_starts_with($route->uri(), 'api/v1/'))
            ->map(fn ($route) => substr($route->uri(), strlen('api/v1/')))
            // The steps have one row each instead of the pattern they share.
            ->flatMap(fn ($uri) => $uri === '{entity}/{uuid}/{action}' ? ['deliveries/{uuid}/dispatch', 'deliveries/{uuid}/deliver', 'deliveries/{uuid}/cancel', 'inspections/{uuid}/verify'] : [$uri])
            ->unique()
            ->reject(fn ($uri) => str_contains($doc, "`{$uri}`"))
            ->values()->all();

        $this->assertSame([], $missing);
    }

    public function test_the_api_reference_explains_every_error_code(): void
    {
        $doc = $this->doc('API.md');
        $codes = [];
        foreach (new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator(app_path(), \FilesystemIterator::SKIP_DOTS)) as $file) {
            preg_match_all("/DomainRuleException\('(\w+)'|'code' => '(\w+)'/", file_get_contents($file->getPathname()), $found);
            array_push($codes, ...array_filter([...$found[1], ...$found[2]]));
        }
        $this->assertGreaterThan(20, count(array_unique($codes)));
        $this->assertSame([], array_values(array_filter(array_unique($codes), fn ($code) => ! str_contains($doc, "`{$code}`"))));
    }

    private function doc(string $name): string
    {
        return str_replace("\r\n", "\n", file_get_contents(base_path("../docs/{$name}")));
    }
}
