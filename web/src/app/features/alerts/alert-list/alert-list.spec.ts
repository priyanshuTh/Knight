import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AlertCount } from '../../../core/alerts/alert-count';
import { Alert } from '../../../shared/models/alert';
import { Page } from '../../../shared/models/page';
import { AlertList } from './alert-list';

describe('AlertList', () => {
  let fixture: ComponentFixture<AlertList>;
  let http: HttpTestingController;
  const recount = vi.fn();
  const ALERTS = '/api/v1/users/me/alerts';

  const log4j: Alert = {
    _id: '6ae0e5fce82f7e034228eb21',
    cve_id: 'CVE-2021-44228',
    name: 'Apache Log4j2 Remote Code Execution Vulnerability',
    vendor: 'Apache',
    product: 'Log4j2',
    version: '2.14.1',
    version_status: 'affected',
    asset_id: '6ae0e5fce82f7e034228eb01',
    created_at: '2026-11-03',
    emailed_at: null,
  };
  const webmail: Alert = {
    ...log4j,
    _id: '6ae0e5fce82f7e034228eb22',
    cve_id: 'CVE-2024-37383',
    name: null,
    vendor: 'Roundcube',
    product: 'Webmail',
    version: null,
    version_status: 'unknown',
  };

  function reply(results: Alert[], total = results.length): Page<Alert> {
    return { page: 1, page_size: 100, pages: Math.ceil(total / 100), total, results };
  }

  beforeEach(async () => {
    recount.mockClear();
    await TestBed.configureTestingModule({
      imports: [AlertList],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: AlertCount, useValue: { recount } },
      ],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AlertList);
  });

  afterEach(() => http.verify());

  async function load(page: Page<Alert>): Promise<HTMLElement> {
    TestBed.tick();
    const request = http.expectOne((req) => req.url === ALERTS);
    expect(request.request.params.get('page_size')).toBe('100');
    request.flush(page);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  // no waiting: test requests don't hold the page busy, so answer, then wait
  function press(page: HTMLElement, label: string): void {
    const buttons = [...page.querySelectorAll('button')];
    buttons.find((button) => button.textContent?.trim().startsWith(label))!.click();
  }

  async function click(page: HTMLElement, label: string): Promise<void> {
    press(page, label);
    await fixture.whenStable();
  }

  async function reloadWith(page: Page<Alert>): Promise<void> {
    const reload = await vi.waitFor(() =>
      http.expectOne((req) => req.url === ALERTS && req.method === 'GET'),
    );
    reload.flush(page);
    await fixture.whenStable();
  }

  function cells(page: HTMLElement): string[][] {
    return [...page.querySelectorAll('tbody tr')].map((row) =>
      [...row.querySelectorAll('td')].map((td) => td.textContent!.replace(/\s+/g, ' ').trim()),
    );
  }

  it('should say it is loading until the alerts arrive', async () => {
    TestBed.tick();
    // whenStable would wait for the reply, so render the loading page now
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('[role="status"]')?.textContent).toContain('Loading…');

    await load(reply([]));
    expect(page.querySelector('[role="status"]')?.textContent).not.toContain('Loading…');
  });

  it('should list each alert with its software', async () => {
    const page = await load(reply([log4j, webmail]));

    expect(cells(page).map((row) => [row[0], ...row.slice(2, 5)])).toEqual([
      ['2026-11-03', 'Apache Log4j2', '2.14.1', 'Affected'],
      ['2026-11-03', 'Roundcube Webmail', 'Not given', 'Not sure'],
    ]);
    // the CVE links to its page, with the name on the line under it
    const vulnerabilities = page.querySelectorAll('tbody td:nth-child(2)');
    const link = vulnerabilities[0].querySelector('a');
    expect(link?.textContent?.trim()).toBe('CVE-2021-44228');
    expect(link?.getAttribute('href')).toBe('/vulnerabilities/CVE-2021-44228');
    expect(vulnerabilities[0].querySelector('.small')?.textContent?.trim()).toBe(log4j.name);
    expect(vulnerabilities[1].querySelector('.small')).toBeNull();
  });

  it('should say so when there are no alerts', async () => {
    const page = await load(reply([]));

    expect(page.querySelector('table')).toBeNull();
    expect(page.textContent).toContain('You have no alerts.');
    expect(page.querySelector('a[href="/my/software"]')).not.toBeNull();
    expect(page.querySelector('#clear-all')).toBeNull();
  });

  it('should say when there are more alerts than it shows', async () => {
    const page = await load(reply([log4j, webmail], 140));

    expect(page.textContent).toContain('Showing the newest 2 of 140.');
  });

  it('should dismiss an alert and count again', async () => {
    const page = await load(reply([log4j, webmail]));

    press(page, 'Dismiss');
    const request = http.expectOne(`${ALERTS}/${log4j._id}`);
    expect(request.request.method).toBe('DELETE');
    request.flush(null, { status: 204, statusText: 'No Content' });
    await reloadWith(reply([webmail]));

    expect(cells(page)).toHaveLength(1);
    expect(page.querySelector('[role="status"]')?.textContent).toContain(
      'Dismissed the alert for CVE-2021-44228.',
    );
    expect(recount).toHaveBeenCalledOnce();
    expect(document.activeElement?.id).toBe('alerts-heading');
  });

  it('should show why the API refused a dismissal', async () => {
    const page = await load(reply([log4j]));

    press(page, 'Dismiss');
    const message = `you have no alert ${log4j._id}`;
    http
      .expectOne(`${ALERTS}/${log4j._id}`)
      .flush({ error: message }, { status: 404, statusText: 'Not Found' });
    await fixture.whenStable();

    expect(page.querySelector('[role="alert"]')?.textContent).toContain(message);
    expect(recount).not.toHaveBeenCalled();
  });

  it('should ask before clearing every alert', async () => {
    const page = await load(reply([log4j, webmail]));

    await click(page, 'Clear all');
    expect(page.querySelector('[role="group"]')?.textContent).toContain('Clear all 2 alerts?');
    expect(document.activeElement?.id).toBe('confirm-clear');

    await click(page, 'Keep');
    expect(page.querySelector('[role="group"]')).toBeNull();
    expect(document.activeElement?.id).toBe('clear-all');

    await click(page, 'Clear all');
    press(page, 'Clear all');
    fixture.detectChanges();
    expect(page.querySelector('#confirm-clear')?.classList).toContain('sending');
    const request = http.expectOne((req) => req.url === ALERTS && req.method === 'DELETE');
    request.flush(null, { status: 204, statusText: 'No Content' });
    await reloadWith(reply([]));

    expect(page.textContent).toContain('You have no alerts.');
    expect(page.querySelector('[role="status"]')?.textContent).toContain(
      'Cleared all your alerts.',
    );
    expect(recount).toHaveBeenCalledOnce();
    expect(document.activeElement?.id).toBe('alerts-heading');
  });

  it('should ask about a single alert in the singular', async () => {
    const page = await load(reply([log4j]));

    await click(page, 'Clear all');
    expect(page.querySelector('[role="group"]')?.textContent).toContain('Clear your alert?');
  });

  it('should keep the question open when clearing fails', async () => {
    const page = await load(reply([log4j]));

    await click(page, 'Clear all');
    press(page, 'Clear all');
    // a browser takes focus off a button once it is disabled
    (document.activeElement as HTMLElement).blur();
    http
      .expectOne((req) => req.url === ALERTS && req.method === 'DELETE')
      .flush({ error: 'too many requests' }, { status: 429, statusText: 'Too Many Requests' });
    await fixture.whenStable();

    expect(page.querySelector('[role="alert"]')?.textContent).toContain('too many requests');
    expect(page.querySelector('[role="group"]')).not.toBeNull();
    expect(document.activeElement?.id).toBe('confirm-clear');
    expect(recount).not.toHaveBeenCalled();
  });

  it('should offer to try again when the alerts do not load', async () => {
    TestBed.tick();
    http
      .expectOne((req) => req.url === ALERTS)
      .flush({ error: 'down' }, { status: 503, statusText: 'Service Unavailable' });
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.textContent).toContain("Knight couldn't load your alerts.");

    press(page, 'Try again');
    await load(reply([log4j]));

    expect(page.querySelectorAll('tbody tr').length).toBe(1);
  });
});
