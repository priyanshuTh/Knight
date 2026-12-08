import { HttpParams, provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { CpeName } from '../../../shared/models/cpe-name';
import { Page } from '../../../shared/models/page';
import { CpeNameList } from './cpe-name-list';

describe('CpeNameList', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;

  const fortios: CpeName = {
    cpe: 'fortinet:fortios',
    vendor: 'Fortinet',
    product: 'FortiOS',
    source: 'records',
  };
  const log4j: CpeName = {
    cpe: 'apache:log4j',
    vendor: 'Apache',
    product: 'Log4j2',
    source: 'admin',
    added_by: 'admin',
    added_on: '2026-12-04',
  };
  const LIST = '/api/v1/cpe-names';

  function reply(results: CpeName[], page = 1, pages = 1): Page<CpeName> {
    return { page, page_size: 10, pages, total: results.length, results };
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'admin/cpe-names', component: CpeNameList }]),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => http.verify());

  async function open(url: string): Promise<TestRequest> {
    await harness.navigateByUrl(url, CpeNameList);
    TestBed.tick();
    return http.expectOne((req) => req.url === LIST && req.method === 'GET');
  }

  async function show(page: Page<CpeName>): Promise<HTMLElement> {
    (await open('/admin/cpe-names')).flush(page);
    await harness.fixture.whenStable();
    return harness.routeNativeElement as HTMLElement;
  }

  async function reloadWith(page: Page<CpeName>): Promise<void> {
    const reload = await vi.waitFor(() =>
      http.expectOne((req) => req.url === LIST && req.method === 'GET'),
    );
    reload.flush(page);
    await harness.fixture.whenStable();
  }

  async function fill(page: HTMLElement, id: string, value: string): Promise<void> {
    const box = page.querySelector<HTMLInputElement>(`#${id}`)!;
    box.value = value;
    box.dispatchEvent(new Event('input'));
    await harness.fixture.whenStable();
  }

  // line breaks in the template come out as runs of spaces
  function text(element: Element | null): string {
    return element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  }

  function rows(page: HTMLElement): string[][] {
    return [...page.querySelectorAll('tbody tr')].map((tr) =>
      [...tr.querySelectorAll('td')].map((td) => td.textContent!.replace(/\s+/g, ' ').trim()),
    );
  }

  function button(page: HTMLElement, label: string): HTMLButtonElement {
    return [...page.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)!;
  }

  function sent(request: TestRequest): Record<string, string | null> {
    const body = request.request.body as HttpParams;
    return Object.fromEntries(body.keys().map((key) => [key, body.get(key)]));
  }

  it('should list each CPE name with where it came from', async () => {
    const page = await show(reply([log4j, fortios]));

    expect(page.querySelector('[role="status"]')?.textContent).toContain('2 CPE names');
    expect(rows(page).map((row) => row.slice(0, 3))).toEqual([
      ['apache:log4j', 'Apache Log4j2', 'Added by admin on 2026-12-04'],
      ['fortinet:fortios', 'Fortinet FortiOS', 'Learned from the records'],
    ]);
    expect(page.textContent).toContain('never matches software with them');
  });

  it('should search through the address, and clear it', async () => {
    const page = await show(reply([log4j, fortios], 1, 3));
    await fill(page, 'search', ' forti ');
    button(page, 'Search').click();

    const request = await vi.waitFor(() => http.expectOne((req) => req.url === LIST));
    expect(request.request.params.get('search')).toBe('forti');
    expect(request.request.params.get('page')).toBe('1');
    expect(TestBed.inject(Router).url).toBe('/admin/cpe-names?search=forti');
    request.flush(reply([fortios]));
    await harness.fixture.whenStable();
    expect(text(page.querySelector('[role="status"]'))).toBe('1 CPE name matching “forti”');

    button(page, 'Clear').click();
    const all = await vi.waitFor(() => http.expectOne((req) => req.url === LIST));
    expect(all.request.params.has('search')).toBe(false);
    all.flush(reply([log4j, fortios]));
    await harness.fixture.whenStable();
    expect(page.querySelector<HTMLInputElement>('#search')!.value).toBe('');
  });

  it('should keep the search when going to the next page', async () => {
    (await open('/admin/cpe-names?search=a')).flush(reply([log4j, fortios], 1, 2));
    await harness.fixture.whenStable();
    const page = harness.routeNativeElement as HTMLElement;
    button(page, 'Next').click();

    const next = await vi.waitFor(() => http.expectOne((req) => req.url === LIST));
    expect(next.request.params.get('page')).toBe('2');
    expect(next.request.params.get('search')).toBe('a');
    next.flush(reply([log4j], 2, 2));
    await harness.fixture.whenStable();
  });

  it('should say so when nothing matches', async () => {
    const page = await show(reply([]));

    expect(page.querySelector('table')).toBeNull();
    expect(page.textContent).toContain('No CPE names match.');
  });

  it('should add a CPE name and say what was saved', async () => {
    const page = await show(reply([fortios]));
    await fill(page, 'cpe', 'cpe:2.3:a:apache:log4j:2.14.1:*:*:*:*:*:*:*');
    await fill(page, 'vendor', 'apache');
    await fill(page, 'product', 'log4j2');
    page.querySelector<HTMLButtonElement>('#add-link')!.click();

    const request = http.expectOne((req) => req.url === LIST && req.method === 'POST');
    expect(sent(request)).toEqual({
      cpe: 'cpe:2.3:a:apache:log4j:2.14.1:*:*:*:*:*:*:*',
      vendor: 'apache',
      product: 'log4j2',
    });
    request.flush(
      { url: 'http://127.0.0.1:4200/api/v1/cpe-names/apache:log4j' },
      { status: 201, statusText: 'Created' },
    );
    await reloadWith(reply([log4j, fortios]));

    expect(page.querySelector('form:last-of-type [role="status"]')?.textContent).toContain(
      'Added apache:log4j.',
    );
    expect(page.querySelector<HTMLInputElement>('#cpe')!.value).toBe('');
    expect(rows(page)).toHaveLength(2);
  });

  it('should not send a CPE name until all three boxes are filled', async () => {
    const page = await show(reply([fortios]));
    await fill(page, 'cpe', 'log4j');
    page.querySelector<HTMLButtonElement>('#add-link')!.click();
    await harness.fixture.whenStable();

    http.expectNone((req) => req.method === 'POST');
    const errors = [...page.querySelectorAll('.invalid-feedback')]
      .map((div) => div.textContent!.trim())
      .filter(Boolean);
    expect(errors).toEqual([
      'A CPE name looks like cpe:2.3:a:apache:log4j:2.14.1:*:*:*:*:*:*:* or apache:log4j',
      "Enter CISA's vendor",
      "Enter CISA's product",
    ]);
  });

  it('should show the API message and give the button its focus back', async () => {
    const page = await show(reply([fortios]));
    await fill(page, 'cpe', 'example:nothing');
    await fill(page, 'vendor', 'Example');
    await fill(page, 'product', 'Nothing');
    const add = page.querySelector<HTMLButtonElement>('#add-link')!;
    add.focus();
    add.click();
    // a browser takes focus off a button once it's disabled
    add.blur();

    http
      .expectOne((req) => req.method === 'POST')
      .flush(
        { error: 'no vulnerability has vendor Example and product Nothing' },
        { status: 400, statusText: 'Bad Request' },
      );
    await harness.fixture.whenStable();

    expect(page.querySelector('form:last-of-type [role="alert"]')?.textContent).toContain(
      'no vulnerability has vendor Example and product Nothing',
    );
    expect(document.activeElement).toBe(add);
  });

  it('should delete a learned CPE name once confirmed', async () => {
    const page = await show(reply([fortios]));
    page.querySelector<HTMLButtonElement>('#delete-0')!.click();
    await harness.fixture.whenStable();

    expect(text(page.querySelector('[role="group"]'))).toContain(
      'Delete fortinet:fortios? The next import learns it again.',
    );
    expect(document.activeElement?.id).toBe('confirm-delete');
    page.querySelector<HTMLButtonElement>('#confirm-delete')!.click();

    const request = http.expectOne(`${LIST}/fortinet%3Afortios`);
    expect(request.request.method).toBe('DELETE');
    request.flush(null, { status: 204, statusText: 'No Content' });
    await reloadWith(reply([]));

    expect(page.textContent).toContain(
      'Deleted fortinet:fortios. The next import learns it again.',
    );
    expect(document.activeElement?.id).toBe('cpe-names-heading');
  });

  it('should keep the question open when the API refuses a delete', async () => {
    const page = await show(reply([fortios]));
    page.querySelector<HTMLButtonElement>('#delete-0')!.click();
    await harness.fixture.whenStable();
    const confirm = page.querySelector<HTMLButtonElement>('#confirm-delete')!;
    confirm.click();
    // a browser takes focus off a button once it's disabled
    confirm.blur();

    const message = "Knight does not know CISA's name for fortinet:fortios";
    http
      .expectOne(`${LIST}/fortinet%3Afortios`)
      .flush({ error: message }, { status: 404, statusText: 'Not Found' });
    await harness.fixture.whenStable();

    expect(text(page.querySelector('[role="alert"]'))).toBe(message);
    expect(page.querySelector('[role="group"]')).not.toBeNull();
    expect(document.activeElement?.id).toBe('confirm-delete');
  });

  it('should leave the CPE name alone on Keep', async () => {
    const page = await show(reply([log4j, fortios]));
    page.querySelector<HTMLButtonElement>('#delete-1')!.click();
    await harness.fixture.whenStable();
    button(page, 'Keep').click();
    await harness.fixture.whenStable();

    http.expectNone((req) => req.method === 'DELETE');
    expect(page.querySelector('[role="group"]')).toBeNull();
    expect(document.activeElement?.id).toBe('delete-1');
  });

  it('should offer to try again when the CPE names do not load', async () => {
    (await open('/admin/cpe-names')).flush(
      { error: 'down' },
      { status: 503, statusText: 'Service Unavailable' },
    );
    await harness.fixture.whenStable();
    const page = harness.routeNativeElement as HTMLElement;
    expect(page.textContent).toContain("Knight couldn't load the CPE names.");

    button(page, 'Try again').click();
    TestBed.tick();
    http.expectOne((req) => req.url === LIST && req.method === 'GET').flush(reply([log4j]));
    await harness.fixture.whenStable();

    expect(rows(page).length).toBe(1);
  });
});
