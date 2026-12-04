import { HttpParams, provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Asset } from '../../../shared/models/asset';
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

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SoftwareList],
      providers: [provideHttpClient(), provideHttpClientTesting()],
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
  // before the reply; answer the request, then wait
  function add(page: HTMLElement): void {
    page.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
  }

  function sent(request: TestRequest, name: string): string | null {
    return (request.request.body as HttpParams).get(name);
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
    expect(cells).toEqual(['Apache', 'Log4j2', '2.14.1', 'High', 'Yes', '2026-10-25']);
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

  it('should add software and say how many vulnerabilities it matches', async () => {
    const page = await load([]);

    await fill(page, 'vendor', 'apache');
    await fill(page, 'product', 'log4j2');
    await fill(page, 'version', '2.14.1');
    await fill(page, 'importance', '3');
    page.querySelector<HTMLInputElement>('#internet-facing')!.click();
    await fixture.whenStable();
    add(page);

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
  });

  it('should leave out a version that was not given', async () => {
    const page = await load([]);

    await fill(page, 'vendor', 'Roundcube');
    await fill(page, 'product', 'Webmail');
    add(page);

    const request = http.expectOne('/api/v1/users/me/assets');
    expect((request.request.body as HttpParams).has('version')).toBe(false);
    expect(sent(request, 'importance')).toBe('2');
    expect(sent(request, 'internet_facing')).toBe('false');
    request.flush(
      { url: 'u', vendor: 'Roundcube', product: 'Webmail', known_vulnerabilities: 1 },
      { status: 201, statusText: 'Created' },
    );
    (await vi.waitFor(() => http.expectOne('/api/v1/users/me/assets'))).flush([]);
    await fixture.whenStable();

    expect(page.querySelector('form [role="status"]')?.textContent).toContain(
      'It matches 1 known exploited vulnerability.',
    );
  });

  it('should not send software without a vendor and product', async () => {
    const page = await load([]);

    await fill(page, 'vendor', '   ');
    add(page);
    await fixture.whenStable();

    http.expectNone('/api/v1/users/me/assets');
    expect(page.querySelector('#vendor')?.getAttribute('aria-invalid')).toBe('true');
    expect(page.querySelector('#vendor-error')?.textContent).toContain('Enter the vendor');
    expect(page.querySelector('#product-error')?.textContent).toContain('Enter the product');
  });

  it('should show why the API refused the software', async () => {
    const page = await load([log4j]);

    await fill(page, 'vendor', 'Apache');
    await fill(page, 'product', 'Log4j2');
    add(page);
    const message = 'you already have Apache Log4j2';
    http
      .expectOne('/api/v1/users/me/assets')
      .flush({ error: message }, { status: 409, statusText: 'Conflict' });
    await fixture.whenStable();

    expect(page.querySelector('[role="alert"]')?.textContent).toContain(message);
    expect(page.querySelector<HTMLInputElement>('#vendor')!.value).toBe('Apache');
  });
});
