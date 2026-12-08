import { HttpParams, provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { OverdueCount } from '../../../core/exposure/overdue-count';
import { Asset } from '../../../shared/models/asset';
import { CpeName } from '../../../shared/models/cpe-name';
import { Page } from '../../../shared/models/page';
import { SoftwareList } from './software-list';

describe('SoftwareList', () => {
  let fixture: ComponentFixture<SoftwareList>;
  let http: HttpTestingController;

  const log4j: Asset = {
    _id: '6ae0e5fce82f7e034228eb01',
    vendor: 'Apache',
    product: 'Log4j2',
    version: '2.14.1',
    importance: 3,
    internet_facing: true,
    added_on: '2026-10-25',
  };

  // the header's count of overdue rows
  const recount = vi.fn();

  beforeEach(async () => {
    recount.mockClear();
    await TestBed.configureTestingModule({
      imports: [SoftwareList],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: OverdueCount, useValue: { recount } },
      ],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(SoftwareList);
  });

  afterEach(() => http.verify());

  // answers the page's request for the member's software
  async function load(assets: Asset[]): Promise<HTMLElement> {
    TestBed.tick();
    http.expectOne('/api/v1/users/me/assets').flush(assets);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  async function fill(page: HTMLElement, id: string, value: string): Promise<void> {
    const box = page.querySelector<HTMLInputElement | HTMLSelectElement>(`#${id}`)!;
    box.value = value;
    box.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  // no waiting here: test requests don't hold the page busy, so it would settle
  // before the reply; answer the request, then wait.
  // Edit and Delete carry hidden words for screen readers, so match the start
  function press(page: HTMLElement, label: string): void {
    const buttons = [...page.querySelectorAll('button')];
    buttons.find((button) => button.textContent?.trim().startsWith(label))!.click();
  }

  // pressed from the keyboard: the button has focus until the page disables it
  function pressWithFocus(page: HTMLElement, label: string): HTMLButtonElement {
    const buttons = [...page.querySelectorAll('button')];
    const button = buttons.find((b) => b.textContent?.trim().startsWith(label))!;
    button.focus();
    button.click();
    // a browser takes focus off a button once it's disabled
    button.blur();
    return button;
  }

  async function click(page: HTMLElement, label: string): Promise<void> {
    press(page, label);
    await fixture.whenStable();
  }

  async function reloadWith(page: HTMLElement, assets: Asset[]): Promise<void> {
    const reload = await vi.waitFor(() => http.expectOne('/api/v1/users/me/assets'));
    reload.flush(assets);
    await fixture.whenStable();
  }

  function sent(request: TestRequest, name: string): string | null {
    return (request.request.body as HttpParams).get(name);
  }

  const apacheLog4j: CpeName = {
    cpe: 'apache:log4j',
    vendor: 'Apache',
    product: 'Log4j2',
    source: 'admin',
  };
  const apacheHttp: CpeName = {
    cpe: 'apache:http_server',
    vendor: 'Apache',
    product: 'HTTP Server',
    source: 'records',
  };

  function names(results: CpeName[], total = results.length): Page<CpeName> {
    return { page: 1, page_size: 8, pages: Math.ceil(total / 8), total, results };
  }

  // the search goes out once the page reacts to the button
  async function suggestWith(page: HTMLElement): Promise<TestRequest> {
    press(page, "Suggest CISA's names");
    return vi.waitFor(() => http.expectOne((req) => req.url === '/api/v1/cpe-names'));
  }

  // template line breaks leave runs of spaces in the text
  function hint(page: HTMLElement): string {
    return page.querySelector('[aria-live="polite"]')!.textContent!.replace(/\s+/g, ' ').trim();
  }

  function suggested(page: HTMLElement): string[] {
    const buttons = page.querySelectorAll('[aria-label="Suggested names"] button');
    return [...buttons].map((button) => button.textContent!.replace(/\s+/g, ' ').trim());
  }

  async function pickLog4j(page: HTMLElement): Promise<void> {
    await fill(page, 'vendor', 'apache');
    await fill(page, 'product', 'log4j');
    (await suggestWith(page)).flush(names([apacheLog4j, apacheHttp]));
    await fixture.whenStable();
    await click(page, 'Apache Log4j2');
  }

  it('should say it is loading until the software arrives', async () => {
    TestBed.tick();
    // whenStable would wait for the reply, so render the loading page now
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('[role="status"]')?.textContent).toContain('Loading…');

    http.expectOne('/api/v1/users/me/assets').flush([]);
    await fixture.whenStable();
    expect(page.querySelector('[role="status"]')?.textContent).not.toContain('Loading…');
  });

  it("should list the member's software", async () => {
    const page = await load([log4j]);

    const cells = [...page.querySelectorAll('tbody td')].map((td) => td.textContent?.trim());
    expect(cells.slice(0, 6)).toEqual(['Apache', 'Log4j2', '2.14.1', 'High', 'Yes', '2026-10-25']);
  });

  it('should fill the gaps when no version was given', async () => {
    const page = await load([{ ...log4j, version: null, importance: 1, internet_facing: false }]);

    const cells = [...page.querySelectorAll('tbody td')].map((td) => td.textContent?.trim());
    expect(cells.slice(2, 5)).toEqual(['Not given', 'Low', 'No']);
  });

  it('should say so when there is no software yet', async () => {
    const page = await load([]);

    expect(page.querySelector('table')).toBeNull();
    expect(page.textContent).toContain("You haven't added any software yet.");
  });

  it('should point to Find my software above the list and when it is empty', async () => {
    const page = await load([]);

    const links = [...page.querySelectorAll('a')].filter(
      (link) => link.getAttribute('href') === '/find-my-software',
    );
    expect(links.length).toBe(2);
  });

  it('should add software and say how many vulnerabilities it matches', async () => {
    const page = await load([]);

    await fill(page, 'vendor', 'apache');
    await fill(page, 'product', 'log4j2');
    await fill(page, 'version', '2.14.1');
    await fill(page, 'importance', '3');
    page.querySelector<HTMLInputElement>('#internet-facing')!.click();
    await fixture.whenStable();
    press(page, 'Add software');
    // a browser draws the sending button before any reply can come
    fixture.detectChanges();
    const adding = page.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(adding.textContent?.trim()).toBe('Adding…');
    expect(adding.classList).toContain('sending');

    const request = http.expectOne('/api/v1/users/me/assets');
    expect(request.request.method).toBe('POST');
    expect(sent(request, 'vendor')).toBe('apache');
    expect(sent(request, 'product')).toBe('log4j2');
    expect(sent(request, 'version')).toBe('2.14.1');
    expect(sent(request, 'importance')).toBe('3');
    expect(sent(request, 'internet_facing')).toBe('true');
    request.flush(
      { url: 'u', vendor: 'Apache', product: 'Log4j2', known_vulnerabilities: 2 },
      { status: 201, statusText: 'Created' },
    );

    const reload = await vi.waitFor(() => http.expectOne('/api/v1/users/me/assets'));
    fixture.detectChanges();
    expect(page.querySelector('[role="status"]')?.textContent).not.toContain('Loading');
    reload.flush([log4j]);
    await fixture.whenStable();

    expect(page.querySelectorAll('tbody tr')).toHaveLength(1);
    expect(page.querySelector('form [role="status"]')?.textContent).toContain(
      'Added Apache Log4j2. It matches 2 known exploited vulnerabilities.',
    );
    expect(page.querySelector<HTMLInputElement>('#vendor')!.value).toBe('');
    expect(page.querySelector<HTMLSelectElement>('#importance')!.value).toBe('2');
    expect(page.querySelector<HTMLInputElement>('#internet-facing')!.checked).toBe(false);
    expect(page.querySelector('.is-invalid')).toBeNull();
    expect(recount).toHaveBeenCalledTimes(1);
  });

  it('should leave out a version that was not given', async () => {
    const page = await load([]);

    await fill(page, 'vendor', 'Roundcube');
    await fill(page, 'product', 'Webmail');
    press(page, 'Add software');

    const request = http.expectOne('/api/v1/users/me/assets');
    expect((request.request.body as HttpParams).has('version')).toBe(false);
    expect(sent(request, 'importance')).toBe('2');
    expect(sent(request, 'internet_facing')).toBe('false');
    request.flush(
      { url: 'u', vendor: 'Roundcube', product: 'Webmail', known_vulnerabilities: 1 },
      { status: 201, statusText: 'Created' },
    );
    await reloadWith(page, []);

    expect(page.querySelector('form [role="status"]')?.textContent).toContain(
      'It matches 1 known exploited vulnerability.',
    );
  });

  it('should not send software without a vendor and product', async () => {
    const page = await load([]);

    await fill(page, 'vendor', '   ');
    await click(page, 'Add software');

    http.expectNone('/api/v1/users/me/assets');
    expect(page.querySelector('#vendor')?.getAttribute('aria-invalid')).toBe('true');
    expect(page.querySelector('#vendor-error')?.textContent).toContain('Enter the vendor');
    expect(page.querySelector('#product-error')?.textContent).toContain('Enter the product');
  });

  it('should show why the API refused the software', async () => {
    const page = await load([log4j]);

    await fill(page, 'vendor', 'Apache');
    await fill(page, 'product', 'Log4j2');
    const add = pressWithFocus(page, 'Add software');
    const message = 'you already have Apache Log4j2';
    http
      .expectOne('/api/v1/users/me/assets')
      .flush({ error: message }, { status: 409, statusText: 'Conflict' });
    await fixture.whenStable();

    expect(page.querySelector('[role="alert"]')?.textContent).toContain(message);
    expect(page.querySelector<HTMLInputElement>('#vendor')!.value).toBe('Apache');
    expect(document.activeElement).toBe(add);
  });

  it("should suggest CISA's names for the product typed", async () => {
    const page = await load([]);

    await fill(page, 'vendor', 'apache');
    await fill(page, 'product', ' log4j ');
    const request = await suggestWith(page);
    expect(request.request.params.get('search')).toBe('log4j');
    expect(request.request.params.get('page_size')).toBe('8');
    fixture.detectChanges();
    expect(hint(page)).toBe('Looking…');

    request.flush(names([apacheLog4j, apacheHttp]));
    await fixture.whenStable();
    expect(hint(page)).toBe('2 suggestions.');
    expect(suggested(page)).toEqual([
      'Apache Log4j2 (apache:log4j)',
      'Apache HTTP Server (apache:http_server)',
    ]);
  });

  it('should search with the vendor when there is no product', async () => {
    const page = await load([]);

    await fill(page, 'vendor', 'Roundcube');
    const request = await suggestWith(page);
    expect(request.request.params.get('search')).toBe('Roundcube');
    request.flush(names([]));
    await fixture.whenStable();

    expect(hint(page)).toBe('No known CPE name matches “Roundcube”.');
    expect(suggested(page)).toEqual([]);
  });

  it('should say when there are more names than it shows', async () => {
    const page = await load([]);

    await fill(page, 'product', 'server');
    (await suggestWith(page)).flush(names([apacheHttp], 12));
    await fixture.whenStable();

    expect(hint(page)).toBe('1 of 12 suggestions. Type more to narrow them down.');

    // adding the software clears them
    await fill(page, 'vendor', 'Apache');
    await fill(page, 'product', 'HTTP Server');
    press(page, 'Add software');
    http
      .expectOne('/api/v1/users/me/assets')
      .flush(
        { url: 'u', vendor: 'Apache', product: 'HTTP Server', known_vulnerabilities: 0 },
        { status: 201, statusText: 'Created' },
      );
    await reloadWith(page, []);
    expect(suggested(page)).toEqual([]);
    expect(hint(page)).toBe('');
  });

  it('should ask for a few letters before suggesting', async () => {
    const page = await load([]);

    await fill(page, 'product', ' j ');
    await click(page, "Suggest CISA's names");

    http.expectNone((req) => req.url === '/api/v1/cpe-names');
    expect(hint(page)).toBe('Type part of the vendor or product first.');

    await fill(page, 'vendor', 'Roundcube');
    await fill(page, 'product', 'Webmail');
    press(page, 'Add software');
    http
      .expectOne('/api/v1/users/me/assets')
      .flush(
        { url: 'u', vendor: 'Roundcube', product: 'Webmail', known_vulnerabilities: 1 },
        { status: 201, statusText: 'Created' },
      );
    await reloadWith(page, []);
    expect(hint(page)).toBe('');
  });

  it("should fill in CISA's spelling and send the CPE name with it", async () => {
    const page = await load([]);

    await pickLog4j(page);
    expect(page.querySelector<HTMLInputElement>('#vendor')!.value).toBe('Apache');
    expect(page.querySelector<HTMLInputElement>('#product')!.value).toBe('Log4j2');
    expect(suggested(page)).toEqual([]);
    expect(hint(page)).toContain('saved with the CPE name apache:log4j');
    expect(document.activeElement?.id).toBe('version');

    press(page, 'Add software');
    const request = http.expectOne('/api/v1/users/me/assets');
    expect(sent(request, 'cpe')).toBe('apache:log4j');
    request.flush(
      { url: 'u', vendor: 'Apache', product: 'Log4j2', known_vulnerabilities: 2 },
      { status: 201, statusText: 'Created' },
    );
    await reloadWith(page, [log4j]);
    expect(hint(page)).toBe('');

    // the next software starts without a picked name
    await fill(page, 'vendor', 'Apache');
    await fill(page, 'product', 'Log4j2');
    expect(hint(page)).toBe('');
  });

  it('should drop the CPE name once the names are changed', async () => {
    const page = await load([]);

    await pickLog4j(page);
    await fill(page, 'product', 'Log4j');
    expect(hint(page)).toBe('');

    press(page, 'Add software');
    const request = http.expectOne('/api/v1/users/me/assets');
    expect((request.request.body as HttpParams).has('cpe')).toBe(false);
    request.flush(
      { url: 'u', vendor: 'Apache', product: 'Log4j2', known_vulnerabilities: 2 },
      { status: 201, statusText: 'Created' },
    );
    await reloadWith(page, [log4j]);
  });

  it('should edit software in its row', async () => {
    const page = await load([log4j]);

    await click(page, 'Edit');
    expect(page.querySelector<HTMLInputElement>('#edit-version')!.value).toBe('2.14.1');
    expect(page.querySelector<HTMLSelectElement>('#edit-importance')!.value).toBe('3');
    expect(page.querySelector<HTMLInputElement>('#edit-internet-facing')!.checked).toBe(true);
    expect(document.activeElement?.id).toBe('edit-version');

    await fill(page, 'edit-version', '2.17.1');
    await fill(page, 'edit-importance', '2');
    press(page, 'Save');
    const request = http.expectOne(`/api/v1/users/me/assets/${log4j._id}`);
    expect(request.request.method).toBe('PUT');
    expect(sent(request, 'version')).toBe('2.17.1');
    expect(sent(request, 'importance')).toBe('2');
    expect(sent(request, 'internet_facing')).toBe('true');
    request.flush({ url: 'u' });
    await reloadWith(page, [{ ...log4j, version: '2.17.1', importance: 2 }]);

    expect(page.querySelector('#edit-version')).toBeNull();
    expect(page.querySelector('tbody')?.textContent).toContain('2.17.1');
    expect(page.querySelector('[role="status"]')?.textContent).toContain('Saved Apache Log4j2.');
    expect(recount).toHaveBeenCalledTimes(1);
    expect(document.activeElement?.id).toBe(`edit-${log4j._id}`);
  });

  it('should keep the row open when the API refuses an edit', async () => {
    const page = await load([log4j]);

    await click(page, 'Edit');
    await fill(page, 'edit-version', '2.17.1');
    const save = pressWithFocus(page, 'Save');
    const message = `you have no asset ${log4j._id}`;
    http
      .expectOne(`/api/v1/users/me/assets/${log4j._id}`)
      .flush({ error: message }, { status: 404, statusText: 'Not Found' });
    await fixture.whenStable();

    expect(page.querySelector('[role="alert"]')?.textContent).toContain(message);
    expect(page.querySelector<HTMLInputElement>('#edit-version')!.value).toBe('2.17.1');
    expect(document.activeElement).toBe(save);
  });

  it('should keep the version when its box is left blank', async () => {
    const page = await load([log4j]);

    await click(page, 'Edit');
    await fill(page, 'edit-version', ' ');
    press(page, 'Save');
    const request = http.expectOne(`/api/v1/users/me/assets/${log4j._id}`);
    expect((request.request.body as HttpParams).has('version')).toBe(false);
    request.flush({ url: 'u' });
    await reloadWith(page, [log4j]);
  });

  it('should put the row back on Cancel', async () => {
    const page = await load([log4j]);

    await click(page, 'Edit');
    await fill(page, 'edit-version', 'something else');
    await click(page, 'Cancel');

    expect(page.querySelector('#edit-version')).toBeNull();
    expect(page.querySelector('tbody')?.textContent).toContain('2.14.1');
    expect(document.activeElement?.id).toBe(`edit-${log4j._id}`);
  });

  it('should ask before deleting software', async () => {
    const page = await load([log4j]);

    await click(page, 'Delete');
    expect(page.querySelector('[role="group"]')?.textContent).toContain('Delete Apache Log4j2?');
    expect(document.activeElement?.id).toBe('confirm-delete');

    await click(page, 'Keep');
    expect(page.querySelector('[role="group"]')).toBeNull();
    expect(document.activeElement?.id).toBe(`delete-${log4j._id}`);

    await click(page, 'Delete');
    press(page, 'Delete');
    const request = http.expectOne(`/api/v1/users/me/assets/${log4j._id}`);
    expect(request.request.method).toBe('DELETE');
    request.flush(null, { status: 204, statusText: 'No Content' });
    await reloadWith(page, []);

    expect(page.querySelector('table')).toBeNull();
    expect(page.querySelector('[role="status"]')?.textContent).toContain('Deleted Apache Log4j2.');
    expect(recount).toHaveBeenCalledTimes(1);
    expect(document.activeElement?.id).toBe('my-software-heading');
  });

  it('should show why the API refused a change', async () => {
    const page = await load([log4j]);

    await click(page, 'Delete');
    const confirm = pressWithFocus(page, 'Delete');
    expect(confirm.id).toBe('confirm-delete');
    const message = `you have no asset ${log4j._id}`;
    http
      .expectOne(`/api/v1/users/me/assets/${log4j._id}`)
      .flush({ error: message }, { status: 404, statusText: 'Not Found' });
    await fixture.whenStable();

    expect(page.querySelector('[role="alert"]')?.textContent).toContain(message);
    expect(page.querySelector('[role="group"]')).not.toBeNull();
    expect(document.activeElement).toBe(confirm);
  });

  it('should offer to try again when the software does not load', async () => {
    TestBed.tick();
    http
      .expectOne('/api/v1/users/me/assets')
      .flush({ error: 'down' }, { status: 503, statusText: 'Service Unavailable' });
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.textContent).toContain("Knight couldn't load your software.");

    press(page, 'Try again');
    await load([log4j]);

    expect(page.querySelectorAll('tbody tr').length).toBe(1);
    expect(page.textContent).not.toContain('Try again');
  });

  it('should offer the filter only once there is software', async () => {
    const page = await load([]);

    expect(page.querySelector('#software-filter')).toBeNull();
  });

  it('should filter the list by vendor, product or version', async () => {
    const v8: Asset = {
      ...log4j,
      _id: '6ae0e5fce82f7e034228eb02',
      vendor: 'Google',
      product: 'Chromium V8',
      version: '131.0.6778.86',
    };
    const page = await load([log4j, v8]);

    await fill(page, 'software-filter', 'v8 google');

    const vendors = [...page.querySelectorAll('tbody tr')].map((tr) => tr.firstChild?.textContent);
    expect(vendors).toEqual(['Google']);
    expect(page.querySelector('app-list-filter [role="status"]')?.textContent?.trim()).toBe(
      'Showing 1 of 2',
    );
    await fill(page, 'software-filter', '2.14');
    expect(page.querySelectorAll('tbody tr').length).toBe(1);
    expect(page.querySelector('tbody td')?.textContent).toBe('Apache');
  });

  it('should say when nothing matches the filter', async () => {
    const page = await load([log4j]);

    await fill(page, 'software-filter', 'oracle');

    expect(page.querySelector('table')).toBeNull();
    expect(page.querySelector('app-empty-state')?.textContent).toContain(
      'No software matches “oracle”.',
    );
  });
});
