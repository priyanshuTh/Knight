import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { filter, firstValueFrom } from 'rxjs';
import { ExposureRow } from '../../../shared/models/exposure';
import { Page } from '../../../shared/models/page';
import { ExposureReport } from './exposure-report';

describe('ExposureReport', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;

  const log4shell: ExposureRow = {
    cve_id: 'CVE-2021-44228',
    name: 'Apache Log4j2 Remote Code Execution Vulnerability',
    vendor: 'Apache',
    product: 'Log4j2',
    version: '2.14.1',
    asset_id: '6ae0e5fce82f7e034228eb01',
    matched_by: 'name',
    version_status: 'affected',
    priority: 20.8,
    fixed: false,
    overdue: true,
    days_open: 40,
    cvss: 10,
    epss: 0.94436,
    ransomware_use: true,
    internet_facing: true,
    importance: 3,
    date_added: '2021-12-10',
    required_action: 'Apply updates per vendor instructions.',
  };

  function reply(results: ExposureRow[], page = 1, pages = 1): Page<ExposureRow> {
    return { page, page_size: 10, pages, total: results.length, results };
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'my/exposure', component: ExposureReport }]),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => http.verify());

  // opens the report at url and returns the request it sends
  async function open(url: string): Promise<TestRequest> {
    await harness.navigateByUrl(url, ExposureReport);
    TestBed.tick();
    return http.expectOne((req) => req.url === '/api/v1/users/me/exposure');
  }

  async function show(page: Page<ExposureRow>): Promise<HTMLElement> {
    (await open('/my/exposure')).flush(page);
    await harness.fixture.whenStable();
    return harness.routeNativeElement as HTMLElement;
  }

  function cells(page: HTMLElement): string[] {
    return [...page.querySelectorAll('tbody td')].map((td) =>
      td.textContent!.replace(/\s+/g, ' ').trim(),
    );
  }

  function statuses(page: HTMLElement): string[] {
    return [...page.querySelectorAll('tbody li')].map((li) => li.textContent!.trim());
  }

  it('should rank each match with its scores and status', async () => {
    const page = await show(reply([log4shell]));

    expect(page.querySelector('[role="status"]')?.textContent).toContain('1 match');
    const row = cells(page);
    expect(row[0]).toBe('20.8');
    expect(row[1]).toContain('CVE-2021-44228');
    expect(row[1]).toContain('Apache Log4j2 Remote Code Execution Vulnerability');
    expect(row.slice(2, 7)).toEqual([
      'Apache Log4j2 version 2.14.1',
      '10.0 Critical',
      '94.4%',
      'Affected',
      '40',
    ]);
    expect(statuses(page)).toEqual(['Overdue', 'Ransomware']);
    const link = page.querySelector<HTMLAnchorElement>('tbody a')!;
    expect(link.getAttribute('href')).toBe('/vulnerabilities/CVE-2021-44228');
    expect(page.querySelector('.badge.text-bg-danger')?.textContent).toBe('Critical');
  });

  it('should fill the gaps for a match with no scores or version', async () => {
    const page = await show(
      reply([
        {
          ...log4shell,
          version: null,
          version_status: 'unknown',
          cvss: undefined,
          epss: undefined,
          overdue: false,
          fixed: true,
          ransomware_use: false,
        },
      ]),
    );

    const row = cells(page);
    expect(row[2]).toBe('Apache Log4j2');
    expect(row.slice(3, 6)).toEqual(['No score', 'No score', 'Unknown']);
    expect(statuses(page)).toEqual(['Fixed']);
  });

  it('should say so when nothing matches', async () => {
    const page = await show(reply([]));

    expect(page.querySelector('table')).toBeNull();
    expect(page.textContent).toContain('None of your software matches');
    expect(page.querySelector('a')?.getAttribute('href')).toBe('/my/software');
  });

  it('should go to the next page through the address', async () => {
    (await open('/my/exposure')).flush(reply([log4shell], 1, 3));
    await harness.fixture.whenStable();

    const router = TestBed.inject(Router);
    const navigated = firstValueFrom(router.events.pipe(filter((e) => e instanceof NavigationEnd)));
    const next = [...harness.routeNativeElement!.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Next',
    )!;
    next.click();
    await navigated;
    TestBed.tick();

    expect(router.url).toBe('/my/exposure?page=2');
    const request = http.expectOne((req) => req.url === '/api/v1/users/me/exposure');
    expect(request.request.params.get('page')).toBe('2');
    request.flush(reply([log4shell], 2, 3));
  });

  it('should show the API message for a page that is out of range', async () => {
    const message = 'page must be a whole number from 1 to 10000';
    (await open('/my/exposure?page=99999')).flush(
      { error: message },
      { status: 400, statusText: 'Bad Request' },
    );
    await harness.fixture.whenStable();

    expect(harness.routeNativeElement?.querySelector('[role="alert"]')?.textContent).toContain(
      message,
    );
  });
});
