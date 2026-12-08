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
import { OverdueCount } from '../../../core/exposure/overdue-count';
import { ExposureRow } from '../../../shared/models/exposure';
import { Page } from '../../../shared/models/page';
import { Vulnerability } from '../../../shared/models/vulnerability';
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

  const record: Vulnerability = {
    cve_id: 'CVE-2021-44228',
    vendor: 'Apache',
    product: 'Log4j2',
    name: 'Apache Log4j2 Remote Code Execution Vulnerability',
    description: 'Apache Log4j2 contains a vulnerability where JNDI features do not protect.',
    required_action: 'Apply updates per vendor instructions.',
    date_added: '2021-12-10',
    due_date: '2021-12-24',
    date_published: '2021-12-10',
    ransomware_use: true,
    cwes: ['CWE-20'],
    cvss: { base_score: 10, severity: 'CRITICAL', vector: null, version: '3.1' },
    epss: null,
    affected: [
      {
        vendor: 'Apache Software Foundation',
        product: 'Apache Log4j2',
        versions: ['2.0-beta9 to before log4j-core*'],
      },
    ],
    references: [
      { url: 'https://logging.apache.org/log4j/2.x/security.html', tags: ['vendor-advisory'] },
    ],
    sources: [],
    notes: [],
  };
  const DETAIL = '/api/v1/vulnerabilities/CVE-2021-44228';

  function reply(results: ExposureRow[], page = 1, pages = 1): Page<ExposureRow> {
    return { page, page_size: 10, pages, total: results.length, results };
  }

  // the header's count of overdue rows
  const recount = vi.fn();

  beforeEach(async () => {
    recount.mockClear();
    TestBed.configureTestingModule({
      providers: [
        { provide: OverdueCount, useValue: { recount } },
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

  // clicks a button that changes the address and returns the request that follows
  async function clickAndLoad(label: string): Promise<TestRequest> {
    const router = TestBed.inject(Router);
    const navigated = firstValueFrom(router.events.pipe(filter((e) => e instanceof NavigationEnd)));
    const buttons = [...harness.routeNativeElement!.querySelectorAll('button')];
    buttons.find((button) => button.textContent?.trim() === label)!.click();
    await navigated;
    TestBed.tick();
    return http.expectOne((req) => req.url === '/api/v1/users/me/exposure');
  }

  async function choose(id: string, value: string): Promise<void> {
    const select = harness.routeNativeElement!.querySelector<HTMLSelectElement>(`#${id}`)!;
    select.value = value;
    select.dispatchEvent(new Event('input'));
    await harness.fixture.whenStable();
  }

  async function tick(id: string): Promise<void> {
    harness.routeNativeElement!.querySelector<HTMLInputElement>(`#${id}`)!.click();
    await harness.fixture.whenStable();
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
    expect(page.querySelector('a[href="/my/fixed"]')).not.toBeNull();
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
    expect(page.querySelector('a[href="/my/software"]')).not.toBeNull();
  });

  it('should go to the next page through the address', async () => {
    (await open('/my/exposure')).flush(reply([log4shell], 1, 3));
    await harness.fixture.whenStable();

    const request = await clickAndLoad('Next');

    expect(TestBed.inject(Router).url).toBe('/my/exposure?page=2');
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

  it('should filter the report through the address, from page 1', async () => {
    (await open('/my/exposure?page=3')).flush(reply([log4shell], 3, 3));
    await harness.fixture.whenStable();

    await choose('min-priority', '14');
    await choose('fixed', 'false');
    await tick('overdue');
    const request = await clickAndLoad('Filter');

    expect(TestBed.inject(Router).url).toBe(
      '/my/exposure?min_priority=14&fixed=false&overdue=true',
    );
    const params = request.request.params;
    expect(params.get('min_priority')).toBe('14');
    expect(params.get('fixed')).toBe('false');
    expect(params.get('overdue')).toBe('true');
    expect(params.has('ransomware')).toBe(false);
    expect(params.get('page')).toBe('1');
    request.flush(reply([log4shell]));
  });

  it('should read the filters from the address', async () => {
    const request = await open('/my/exposure?ransomware=true&page=2');
    expect(request.request.params.get('ransomware')).toBe('true');
    expect(request.request.params.get('page')).toBe('2');
    request.flush(reply([log4shell], 2, 2));
    await harness.fixture.whenStable();

    const box = harness.routeNativeElement!.querySelector<HTMLInputElement>('#ransomware')!;
    expect(box.checked).toBe(true);
  });

  it('should say when nothing matches the filters', async () => {
    (await open('/my/exposure?overdue=true')).flush(reply([]));
    await harness.fixture.whenStable();

    const page = harness.routeNativeElement as HTMLElement;
    expect(page.textContent).toContain('Nothing matches these filters.');
    expect(page.textContent).not.toContain('None of your software matches');
  });

  it('should clear the filters and the form', async () => {
    (await open('/my/exposure?overdue=true&page=2')).flush(reply([log4shell], 2, 2));
    await harness.fixture.whenStable();

    const request = await clickAndLoad('Clear');

    expect(TestBed.inject(Router).url).toBe('/my/exposure');
    expect(request.request.params.has('overdue')).toBe(false);
    request.flush(reply([log4shell]));
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement!.querySelector<HTMLInputElement>('#overdue')!.checked).toBe(
      false,
    );
  });

  it('should untick a box that was never applied when Clear is pressed', async () => {
    (await open('/my/exposure')).flush(reply([log4shell]));
    await harness.fixture.whenStable();

    await tick('overdue');
    const clear = [...harness.routeNativeElement!.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Clear',
    )!;
    clear.click();
    await harness.fixture.whenStable();

    expect(harness.routeNativeElement!.querySelector<HTMLInputElement>('#overdue')!.checked).toBe(
      false,
    );
  });

  // no waiting after the press: test requests don't hold the page busy, so it would
  // settle before the reply; answer the request, then wait
  function press(label: string): void {
    const buttons = [...harness.routeNativeElement!.querySelectorAll('button')];
    buttons.find((button) => button.textContent?.trim().startsWith(label))!.click();
  }

  async function reloadWith(page: Page<ExposureRow>): Promise<void> {
    const reload = await vi.waitFor(() =>
      http.expectOne((req) => req.url === '/api/v1/users/me/exposure'),
    );
    harness.detectChanges();
    expect(harness.routeNativeElement!.querySelector('[role="status"]')?.textContent).not.toContain(
      'Loading',
    );
    reload.flush(page);
    await harness.fixture.whenStable();
  }

  it('should mark a match as fixed and fetch the report again', async () => {
    const page = await show(reply([log4shell]));

    press('Mark as fixed');
    harness.detectChanges();
    expect(page.querySelector('tbody button')?.classList).toContain('sending');
    const request = http.expectOne('/api/v1/users/me/fixed/CVE-2021-44228');
    expect(request.request.method).toBe('PUT');
    request.flush(
      { message: 'CVE-2021-44228 is marked as fixed' },
      { status: 201, statusText: 'Created' },
    );
    await reloadWith(reply([{ ...log4shell, fixed: true, overdue: false }]));

    expect(page.textContent).toContain('Marked CVE-2021-44228 as fixed.');
    expect(page.querySelector('tbody button')?.textContent).toContain('Unmark');
    expect(document.activeElement?.id).toBe('exposure-heading');
    expect(recount).toHaveBeenCalledTimes(1);
  });

  it('should unmark a fixed match', async () => {
    const page = await show(reply([{ ...log4shell, fixed: true, overdue: false }]));

    press('Unmark');
    const request = http.expectOne('/api/v1/users/me/fixed/CVE-2021-44228');
    expect(request.request.method).toBe('DELETE');
    request.flush(null, { status: 204, statusText: 'No Content' });
    await reloadWith(reply([log4shell]));

    expect(page.textContent).toContain('CVE-2021-44228 is no longer marked as fixed.');
    expect(recount).toHaveBeenCalledTimes(1);
    expect(page.querySelector('tbody button')?.textContent).toContain('Mark as fixed');
  });

  it('should show why the API would not mark it as fixed', async () => {
    const page = await show(reply([log4shell]));

    const button = page.querySelector<HTMLButtonElement>('tbody button')!;
    button.focus();
    button.click();
    // a browser takes focus off a button once it's disabled
    button.blur();
    const message = 'CVE-2021-44228 does not affect any of your software';
    http
      .expectOne('/api/v1/users/me/fixed/CVE-2021-44228')
      .flush({ error: message }, { status: 400, statusText: 'Bad Request' });
    await harness.fixture.whenStable();

    expect(page.querySelector('[role="alert"]')?.textContent).toContain(message);
    expect(button.disabled).toBe(false);
    expect(recount).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(button);
  });

  // the reply is handled a few steps after it lands, so let those run, then wait
  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve));
    await harness.fixture.whenStable();
  }

  function howToFix(page: HTMLElement): HTMLButtonElement {
    const buttons = [...page.querySelectorAll<HTMLButtonElement>('tbody button')];
    return buttons.find((button) => button.textContent?.trim().startsWith('How to fix'))!;
  }

  async function openFix(page: HTMLElement): Promise<void> {
    press('How to fix');
    http.expectOne(DETAIL).flush(record);
    await settle();
    expect(page.querySelector('#fix-panel')?.textContent).toContain('logging.apache.org');
  }

  it('should open How to fix under its row and load the vulnerability once', async () => {
    const page = await show(reply([log4shell]));
    expect(howToFix(page).getAttribute('aria-expanded')).toBe('false');
    expect(page.querySelector('#fix-panel')).toBeNull();

    await openFix(page);

    expect(howToFix(page).getAttribute('aria-expanded')).toBe('true');
    expect(howToFix(page).getAttribute('aria-controls')).toBe('fix-panel');
    const panel = page.querySelector('#fix-panel')!;
    expect(panel.querySelector('h2')?.textContent).toBe('How to fix CVE-2021-44228');
    expect(panel.textContent).toContain("The record doesn't name a fixed version");

    press('How to fix');
    await harness.fixture.whenStable();
    expect(howToFix(page).getAttribute('aria-expanded')).toBe('false');
    expect(howToFix(page).hasAttribute('aria-controls')).toBe(false);
    expect(page.querySelector('#fix-panel')).toBeNull();

    press('How to fix');
    await harness.fixture.whenStable();
    http.expectNone(DETAIL);
    expect(page.querySelector('#fix-panel')?.textContent).toContain('logging.apache.org');
  });

  it('should load the vulnerability again when Try again is pressed', async () => {
    const page = await show(reply([log4shell]));

    press('How to fix');
    http.expectOne(DETAIL).flush(null, { status: 503, statusText: 'Service Unavailable' });
    await settle();
    expect(page.querySelector('#fix-panel')?.textContent).toContain(
      "Knight couldn't load the fix for CVE-2021-44228.",
    );

    press('Try again');
    await harness.fixture.whenStable();
    expect(page.querySelector('#fix-panel')?.textContent).not.toContain("couldn't load");
    expect(page.querySelector('#fix-panel [role="status"]')).not.toBeNull();
    http.expectOne(DETAIL).flush(record);
    await settle();
    expect(page.querySelector('#fix-panel')?.textContent).toContain('logging.apache.org');
    expect(page.querySelector('#fix-panel')?.textContent).not.toContain("couldn't load");
  });

  it('should mark it as fixed from How to fix', async () => {
    const page = await show(reply([log4shell]));
    await openFix(page);

    press("I've installed the fix");
    const request = http.expectOne('/api/v1/users/me/fixed/CVE-2021-44228');
    expect(request.request.method).toBe('PUT');
    request.flush(
      { message: 'CVE-2021-44228 is marked as fixed' },
      { status: 201, statusText: 'Created' },
    );
    await reloadWith(reply([{ ...log4shell, fixed: true, overdue: false }]));

    expect(page.textContent).toContain('Marked CVE-2021-44228 as fixed.');
    expect(page.querySelector('#fix-panel')).toBeNull();
  });

  it('should check the software again once the version is changed', async () => {
    const page = await show(reply([log4shell]));
    await openFix(page);

    const box = page.querySelector<HTMLInputElement>('#fix-version')!;
    box.value = '2.17.1';
    box.dispatchEvent(new Event('input'));
    await harness.fixture.whenStable();
    press('Change my version');
    http.expectOne('/api/v1/users/me/assets').flush([
      {
        _id: log4shell.asset_id,
        vendor: 'Apache',
        product: 'Log4j2',
        version: '2.14.1',
        importance: 3,
        internet_facing: true,
        added_on: '2026-12-08',
      },
    ]);
    const change = await vi.waitFor(() =>
      http.expectOne(`/api/v1/users/me/assets/${log4shell.asset_id}`),
    );
    expect(change.request.method).toBe('PUT');
    change.flush({ url: `/api/v1/users/me/assets/${log4shell.asset_id}` });
    await reloadWith(reply([{ ...log4shell, version: '2.17.1', version_status: 'unknown' }]));

    expect(page.textContent).toContain('Changed 1 row of Apache Log4j2 to version 2.17.1.');
    expect(recount).toHaveBeenCalledTimes(1);
    expect(page.querySelector('#fix-panel')).toBeNull();
    expect(document.activeElement?.id).toBe('exposure-heading');
  });

  it('should offer to try again when the report does not load', async () => {
    (await open('/my/exposure')).flush(
      { error: 'down' },
      { status: 503, statusText: 'Service Unavailable' },
    );
    await harness.fixture.whenStable();
    const page = harness.routeNativeElement as HTMLElement;
    expect(page.textContent).toContain("Knight couldn't load your matches.");
    expect(page.querySelector('[role="alert"]')).toBeNull();

    [...page.querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Try again')!
      .click();
    TestBed.tick();
    http.expectOne((req) => req.url === '/api/v1/users/me/exposure').flush(reply([log4shell]));
    await harness.fixture.whenStable();

    expect(page.querySelectorAll('tbody tr').length).toBe(1);
  });
});
