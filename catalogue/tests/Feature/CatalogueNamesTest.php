<?php

namespace Tests\Feature;

use App\Models\Vulnerability;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use RuntimeException;
use Tests\TestCase;

class CatalogueNamesTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        // truncate must never reach a real catalogue
        $this->assertStringEndsWith('_test', config('database.connections.mongodb.database'));
        Vulnerability::truncate();
    }

    public function test_it_counts_the_vulnerabilities_under_each_name(): void
    {
        Vulnerability::insert([
            ['cve_id' => 'CVE-2024-7971', 'vendor' => 'Google', 'product' => 'Chromium V8'],
            ['cve_id' => 'CVE-2021-44228', 'vendor' => 'Apache', 'product' => 'Log4j2'],
            ['cve_id' => 'CVE-2024-4947', 'vendor' => 'Google', 'product' => 'Chromium V8'],
            ['cve_id' => 'CVE-2023-4863', 'vendor' => 'Google', 'product' => 'Chromium WebP'],
        ]);

        $response = $this->getJson('/api/v1/catalogue/names')->assertOk();

        $this->assertSame([
            ['vendor' => 'Apache', 'product' => 'Log4j2', 'flaws' => 1],
            ['vendor' => 'Google', 'product' => 'Chromium V8', 'flaws' => 2],
            ['vendor' => 'Google', 'product' => 'Chromium WebP', 'flaws' => 1],
        ], $response->json());
    }

    public function test_it_sorts_names_as_people_read_them(): void
    {
        Vulnerability::insert([
            ['cve_id' => 'CVE-2022-1388', 'vendor' => 'Zoho', 'product' => 'ManageEngine'],
            ['cve_id' => 'CVE-2022-26352', 'vendor' => 'dotCMS', 'product' => 'dotCMS'],
            ['cve_id' => 'CVE-2025-68613', 'vendor' => 'n8n', 'product' => 'n8n'],
            ['cve_id' => 'CVE-2021-44228', 'vendor' => 'Apache', 'product' => 'Log4j2'],
        ]);

        $vendors = array_column($this->getJson('/api/v1/catalogue/names')->json(), 'vendor');

        $this->assertSame(['Apache', 'dotCMS', 'n8n', 'Zoho'], $vendors);
    }

    public function test_it_keeps_cisas_spelling_with_stray_spaces(): void
    {
        Vulnerability::insert([
            ['cve_id' => 'CVE-2024-21338', 'vendor' => 'Microsoft', 'product' => 'Windows'],
            ['cve_id' => 'CVE-2024-38193', 'vendor' => 'Microsoft', 'product' => 'Windows '],
        ]);

        $this->getJson('/api/v1/catalogue/names')->assertExactJson([
            ['vendor' => 'Microsoft', 'product' => 'Windows', 'flaws' => 1],
            ['vendor' => 'Microsoft', 'product' => 'Windows ', 'flaws' => 1],
        ]);
    }

    public function test_an_empty_catalogue_gives_an_empty_list(): void
    {
        $this->getJson('/api/v1/catalogue/names')->assertOk()->assertExactJson([]);
    }

    public function test_errors_come_back_as_the_api_sends_them(): void
    {
        $this->getJson('/api/v1/catalogue/nothing')->assertNotFound()->assertJsonStructure(['error']);
        $this->postJson('/api/v1/catalogue/names')
            ->assertMethodNotAllowed()
            ->assertHeader('Allow', 'GET, HEAD')
            ->assertJsonStructure(['error']);
    }

    public function test_a_database_that_does_not_answer_gives_a_503(): void
    {
        config([
            'database.connections.mongodb.dsn' => 'mongodb://127.0.0.1:9',
            'database.connections.mongodb.options.serverSelectionTimeoutMS' => 200,
        ]);
        DB::purge('mongodb');

        $this->getJson('/api/v1/catalogue/names')
            ->assertServiceUnavailable()
            ->assertExactJson(['error' => 'the database is not available, try again later']);
    }

    public function test_a_failure_hides_its_details_outside_debugging(): void
    {
        config(['app.debug' => false]);
        Route::get('/api/v1/catalogue/broken', fn () => throw new RuntimeException('secret detail'));

        $this->getJson('/api/v1/catalogue/broken')
            ->assertInternalServerError()
            ->assertExactJson(['error' => 'the catalogue service failed']);
    }
}
