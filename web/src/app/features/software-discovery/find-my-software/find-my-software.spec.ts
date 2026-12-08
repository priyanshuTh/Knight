import { HttpParams, provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Auth, User } from '../../../core/auth/auth';
import { ErrorMessage } from '../../../core/errors/error-message';
import { OverdueCount } from '../../../core/exposure/overdue-count';
import { CatalogueName } from '../catalogue-names';
import { FindMySoftware } from './find-my-software';

describe('FindMySoftware', () => {
  let fixture: ComponentFixture<FindMySoftware>;
  let http: HttpTestingController;
  const user = signal<User | null>(null);
  const member: User = {
    username: 'aoife',
    name: 'Aoife',
    email: 'aoife@example.com',
    admin: false,
  };

  const names: CatalogueName[] = [
    { vendor: 'Google', product: 'Chromium V8', flaws: 41 },
    { vendor: 'Microsoft', product: 'Edge', flaws: 2 },
    { vendor: 'Microsoft', product: 'Windows', flaws: 173 },
    { vendor: 'Microsoft', product: 'Windows ', flaws: 2 },
  ];

  // a Chromium browser on Windows 11, as its client hints describe it
  function useBrowser(brand: string, version: string): void {
    Object.defineProperty(navigator, 'userAgentData', {
      configurable: true,
      value: {
        platform: 'Windows',
        getHighEntropyValues: () =>
          Promise.resolve({
            platformVersion: '15.0.0',
            fullVersionList: [
              { brand: 'Chromium', version: '131.0.6778.86' },
              { brand, version },
            ],
          }),
      },
    });
  }

  // the header's count of overdue rows
  const recount = vi.fn();

  beforeEach(async () => {
    user.set(null);
    recount.mockClear();
    useBrowser('Microsoft Edge', '131.0.2903.86');
    await TestBed.configureTestingModule({
      imports: [FindMySoftware],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: Auth, useValue: { user, isAdmin: signal(false), logout: vi.fn() } },
        { provide: OverdueCount, useValue: { recount } },
      ],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(FindMySoftware);
  });

  afterEach(() => {
    http.verify();
    delete (navigator as { userAgentData?: unknown }).userAgentData;
    delete (navigator as { userAgent?: string }).userAgent;
  });

  // the first page of the API's list, which the names are read from
  function namesPage(): TestRequest {
    return http.expectOne(
      (req) => req.url === '/api/v1/vulnerabilities' && req.params.get('page') === '1',
    );
  }

  // the names as the API's only page, a row for each flaw
  function onePage(list: CatalogueName[]) {
    const results = list.flatMap(({ vendor, product, flaws }) =>
      Array.from({ length: flaws }, () => ({ vendor, product })),
    );
    return { page: 1, page_size: 100, pages: 1, total: results.length, results };
  }

  async function load(): Promise<HTMLElement> {
    TestBed.tick();
    namesPage().flush(onePage(names));
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  async function untick(page: HTMLElement, id: string): Promise<void> {
    page.querySelector<HTMLInputElement>(`#${id}`)!.click();
    await fixture.whenStable();
  }

  function addButton(page: HTMLElement): HTMLButtonElement {
    return page.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  }

  // the requests go one at a time, so each waits until the one before has its answer
  async function answer(status: number, body: object = {}): Promise<HttpParams> {
    const request: TestRequest = await vi.waitFor(() =>
      http.expectOne({ method: 'POST', url: '/api/v1/users/me/assets' }),
    );
    request.flush(body, { status, statusText: status === 201 ? 'Created' : 'Refused' });
    return request.request.body as HttpParams;
  }

  it('should show what it found, with the flaws CISA lists under its names', async () => {
    const page = await load();

    const headings = [...page.querySelectorAll('h3')].map((h3) => h3.textContent?.trim());
    expect(headings).toEqual(['Microsoft Edge', 'Windows 11']);
    const sections = page.querySelectorAll('section');
    expect(sections[0].textContent).toContain(
      'CISA lists 43 actively exploited flaws under 2 names',
    );
    expect(sections[0].textContent).toContain('Google Chromium V8: 41 flaws');
    expect(sections[0].textContent).toContain("It's built on Chromium");
    expect(sections[1].textContent).not.toContain("It's built on Chromium");
    // the name with a stray space can never match, so it isn't counted
    expect(sections[1].textContent).toContain(
      'CISA lists 173 actively exploited flaws under 1 name',
    );
    expect(sections[1].textContent).toContain('Start > Settings > Windows Update');
  });

  it('should fill in the versions it found and say how to find the rest', async () => {
    const page = await load();

    expect(page.querySelector<HTMLInputElement>('#edge-version')!.value).toBe('131.0.2903.86');
    expect(page.querySelector<HTMLInputElement>('#windows-version')!.value).toBe('');
    expect(page.querySelector('#windows-version-help')!.textContent).toContain('winver');
    expect(page.querySelector<HTMLInputElement>('#edge-internet-facing')!.checked).toBe(true);
    expect(page.querySelector<HTMLInputElement>('#windows-internet-facing')!.checked).toBe(false);
  });

  it('should send a guest to log in before adding', async () => {
    const page = await load();

    expect(addButton(page)).toBeNull();
    const login = page.querySelector<HTMLAnchorElement>('a[href^="/login"]')!;
    expect(login.getAttribute('href')).toBe('/login?returnUrl=%2Ffind-my-software');
  });

  it('should add each name one at a time and sum up', async () => {
    user.set(member);
    const page = await load();

    addButton(page).click();
    const edge = await answer(201);
    await fixture.whenStable();
    expect(addButton(page).textContent?.trim()).toBe('Adding 2 of 3…');
    expect(addButton(page).classList).toContain('sending');
    const engine = await answer(201);
    const windows = await answer(409, { error: 'you already have Microsoft Windows' });
    await fixture.whenStable();

    expect(edge.toString()).toBe(
      'vendor=Microsoft&product=Edge&importance=2&internet_facing=true&version=131.0.2903.86',
    );
    // Chrome's engine names go without a version, as Edge's numbers aren't Chrome's
    expect(engine.get('product')).toBe('Chromium V8');
    expect(engine.has('version')).toBe(false);
    expect(windows.get('internet_facing')).toBe('false');
    const summary = page.querySelector<HTMLElement>('#find-summary')!;
    expect(summary.textContent).toContain('Added 2 to My software. 1 was already there.');
    expect(summary.querySelector('a')!.getAttribute('href')).toBe('/my/exposure');
    expect(document.activeElement).toBe(summary);
    expect(recount).toHaveBeenCalledTimes(1);
  });

  it('should send what the user changed and leave out what they untick', async () => {
    user.set(member);
    const page = await load();
    const version = page.querySelector<HTMLInputElement>('#windows-version')!;
    version.value = '10.0.22631.4460';
    version.dispatchEvent(new Event('input'));
    const importance = page.querySelector<HTMLSelectElement>('#windows-importance')!;
    importance.value = '3';
    importance.dispatchEvent(new Event('input'));
    await untick(page, 'edge-add');

    addButton(page).click();
    const windows = await answer(201);
    await fixture.whenStable();

    expect(windows.get('product')).toBe('Windows');
    expect(windows.get('version')).toBe('10.0.22631.4460');
    expect(windows.get('importance')).toBe('3');
    expect(page.querySelector('#find-summary')!.textContent).toContain('Added 1 to My software.');
  });

  it('should ask for a program when none is ticked', async () => {
    user.set(member);
    const page = await load();
    await untick(page, 'edge-add');
    await untick(page, 'windows-add');

    addButton(page).click();
    await fixture.whenStable();

    expect(page.querySelector('[role="alert"]')!.textContent).toContain(
      'Tick a program to add first',
    );
  });

  it('should stop at a refusal and say how far it got', async () => {
    user.set(member);
    const page = await load();

    addButton(page).click();
    await answer(201);
    await answer(400, { error: 'version must be 50 characters or fewer' });
    await fixture.whenStable();

    expect(page.querySelector('[role="alert"]')!.textContent).toContain(
      'version must be 50 characters or fewer',
    );
    expect(page.querySelector('#find-summary')!.textContent).toContain(
      'Stopped at 2 of 3. Added 1 to My software.',
    );
    expect(addButton(page).disabled).toBe(false);
  });

  it('should offer members the import, and guests a way to log in for it', async () => {
    const page = await load();

    expect(page.querySelector('app-import-list')).toBeNull();
    expect(page.textContent).toContain('to import a list of the programs on your computer');
    user.set(member);
    await fixture.whenStable();

    expect(page.querySelector('app-import-list')).not.toBeNull();
  });

  it('should offer to try again when the names do not load', async () => {
    TestBed.tick();
    namesPage().flush(null, { status: 502, statusText: 'Bad Gateway' });
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    // the banner the error interceptor shows for a failed request
    const banner = TestBed.inject(ErrorMessage);
    banner.show('Knight is not answering, so try again in a moment');

    expect(page.textContent).toContain("Knight couldn't load CISA's names.");
    expect(page.querySelector('section')).toBeNull();
    [...page.querySelectorAll('button')].find((b) => b.textContent?.includes('Try again'))!.click();
    TestBed.tick();
    namesPage().flush(onePage(names));
    await fixture.whenStable();

    expect(page.querySelectorAll('section').length).toBe(2);
    expect(banner.text()).toBe('');
  });

  it('should not ask for the version of a browser whose names all go without one', async () => {
    useBrowser('Opera', '114.0.5282.102');
    fixture.destroy();
    fixture = TestBed.createComponent(FindMySoftware);

    const page = await load();

    expect(page.querySelector('h3')!.textContent).toContain('Opera');
    expect(page.querySelector('#opera-version')).toBeNull();
    expect(page.querySelector('#opera-importance')).not.toBeNull();
    expect(page.querySelector('section')!.textContent).toContain(
      'CISA lists 41 actively exploited flaws under 1 name',
    );
  });

  it('should say when it knows neither the browser nor its system', async () => {
    delete (navigator as { userAgentData?: unknown }).userAgentData;
    Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'curl/8.10.1' });
    fixture.destroy();
    fixture = TestBed.createComponent(FindMySoftware);

    const page = await load();

    expect(page.textContent).toContain("Knight doesn't know this browser or its system");
    expect(page.querySelector('a[href="/my/software"]')).not.toBeNull();
  });
});
