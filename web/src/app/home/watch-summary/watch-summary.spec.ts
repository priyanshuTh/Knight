import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Auth, User } from '../../core/auth/auth';
import { OverdueCount } from '../../core/exposure/overdue-count';
import { Asset } from '../../shared/models/asset';
import { ExposureRow } from '../../shared/models/exposure';
import { WatchSummary } from './watch-summary';

describe('WatchSummary', () => {
  let fixture: ComponentFixture<WatchSummary>;
  let http: HttpTestingController;
  let page: HTMLElement;
  const user = signal<User | null>(null);
  const overdue = signal(0);
  const member: User = {
    username: 'aoife',
    name: 'Aoife',
    email: 'aoife@example.com',
    admin: false,
  };

  const asset = (vendor: string, product: string): Asset => ({
    _id: `${vendor}-${product}`,
    vendor,
    product,
    version: null,
    importance: 2,
    internet_facing: false,
    added_on: '2026-10-01',
  });
  // Chrome's two names are one program; Log4j2 isn't in the software map, so it is its own
  const software = [
    asset('Google', 'Chromium V8'),
    asset('Google', 'Chromium Mojo'),
    asset('Microsoft', 'Win32k'),
    asset('Apache', 'Log4j2'),
  ];
  const log4shell = {
    cve_id: 'CVE-2021-44228',
    product: 'Log4j2',
    priority: 18.44,
    version_status: 'affected',
  } as ExposureRow;

  beforeEach(async () => {
    user.set(null);
    overdue.set(0);
    await TestBed.configureTestingModule({
      imports: [WatchSummary],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: Auth, useValue: { user } },
        { provide: OverdueCount, useValue: { total: overdue } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(WatchSummary);
    page = fixture.nativeElement;
  });

  afterEach(() => http.verify());

  async function load(assets: Asset[], top: ExposureRow[]): Promise<void> {
    user.set(member);
    TestBed.tick();
    http.expectOne('/api/v1/users/me/assets').flush(assets);
    const exposure = http.expectOne((req) => req.url === '/api/v1/users/me/exposure');
    expect(exposure.request.params.get('fixed')).toBe('false');
    expect(exposure.request.params.get('page_size')).toBe('1');
    exposure.flush({ page: 1, page_size: 1, pages: 1, total: top.length, results: top });
    await fixture.whenStable();
  }

  const tile = (label: string) =>
    [...page.querySelectorAll<HTMLAnchorElement>('a.watch-tile')].find(
      (a) => a.querySelector('p')?.textContent?.trim() === label,
    )!;
  // a tile's paragraphs, as a screen reader says them
  const words = (element: Element) =>
    [...element.querySelectorAll('p')]
      .map((p) => p.textContent!.replace(/\s+/g, ' ').trim())
      .join(' ');

  it('should show a guest where to start and ask for nothing', async () => {
    await fixture.whenStable();

    const links = [...page.querySelectorAll('a')].map((a) => [
      a.textContent?.trim(),
      a.getAttribute('href'),
    ]);
    expect(links).toEqual([
      ['Find my software', '/find-my-software'],
      ['Log in', '/login'],
    ]);
  });

  it('should show what is overdue, the top priority and the programs, each linked', async () => {
    overdue.set(3);
    await load(software, [log4shell]);

    expect(words(tile('Overdue'))).toBe('Overdue 3 Past the time to fix them');
    expect(tile('Overdue').getAttribute('href')).toBe('/my/exposure?overdue=true');
    expect(words(tile('Top priority'))).toBe('Top priority 18.4 of 21 CVE-2021-44228 in Log4j2');
    expect(tile('Top priority').getAttribute('href')).toBe('/my/exposure');
    expect(words(tile('Programs watched'))).toBe('Programs watched 3 4 rows in My software');
    expect(tile('Programs watched').getAttribute('href')).toBe('/my/software');
  });

  it('should say when nothing is overdue and nothing open affects the versions', async () => {
    await load([asset('Apache', 'Log4j2')], [{ ...log4shell, version_status: 'unaffected' }]);

    expect(words(tile('Overdue'))).toBe('Overdue 0 Nothing is overdue');
    expect(words(tile('Top priority'))).toBe(
      'Top priority None Nothing open affects your versions',
    );
    expect(words(tile('Programs watched'))).toBe('Programs watched 1 1 row in My software');
  });

  it('should start a member with no software off', async () => {
    await load([], []);

    expect(page.querySelector('a.watch-tile')).toBeNull();
    expect(page.textContent).toContain('Knight has nothing to watch yet.');
    expect(page.querySelector('a[href="/find-my-software"]')?.textContent?.trim()).toBe(
      'Find my software',
    );
  });

  it('should offer to try again when the watch does not load', async () => {
    user.set(member);
    TestBed.tick();
    http.expectOne('/api/v1/users/me/assets').flush(null, { status: 500, statusText: 'Error' });
    http.expectOne((req) => req.url === '/api/v1/users/me/exposure').flush({ results: [] });
    await fixture.whenStable();

    expect(page.textContent).toContain("Knight couldn't load your watch.");
    expect(page.querySelector('a.watch-tile')).toBeNull();
  });
});
