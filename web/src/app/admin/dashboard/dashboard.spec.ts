import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Dashboard } from './dashboard';

describe('Dashboard', () => {
  let fixture: ComponentFixture<Dashboard>;
  let http: HttpTestingController;
  let page: HTMLElement;

  const URLS: Record<string, string> = {
    summary: '/api/v1/stats/summary',
    severity: '/api/v1/stats/severity',
    users: '/api/v1/users',
  };
  const REPLIES: Record<string, object> = {
    summary: { total: 1767, ransomware: 300, average_cvss: 8.1, newest: [] },
    severity: [
      { severity: 'low', count: 10 },
      { severity: 'critical', count: 623 },
      { severity: 'no score', count: 5 },
    ],
    users: { page: 1, page_size: 1, pages: 1042, total: 1042, results: [] },
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Dashboard],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(Dashboard);
    http = TestBed.inject(HttpTestingController);
    page = fixture.nativeElement;
    TestBed.tick();
  });

  afterEach(() => http.verify());

  // answers each report with the replies above unless given
  function answer(replies: Record<string, object> = {}, skip = '') {
    for (const [name, reply] of Object.entries({ ...REPLIES, ...replies })) {
      if (name !== skip) http.expectOne((req) => req.url === URLS[name]).flush(reply);
    }
  }

  // the number under a tile's label
  function tile(label: string): string | undefined {
    const labels = [...page.querySelectorAll('.knight-panel p:first-child')];
    return (
      labels.find((p) => p.textContent === label)?.nextElementSibling?.textContent ?? undefined
    );
  }

  const status = () => page.querySelector('[role="status"]')?.textContent?.trim();

  it.each(Object.keys(URLS))(
    'should say it is loading until the %s reply arrives',
    async (last) => {
      answer({}, last);
      // whenStable would wait for the last reply, so let the others land and render now
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
      expect(status()).toContain('Loading…');

      http.expectOne((req) => req.url === URLS[last]).flush(REPLIES[last]);
      await fixture.whenStable();
      expect(status()).toBe('');
    },
  );

  it('should show the totals and the severities strongest first', async () => {
    const users = http.expectOne((req) => req.url === '/api/v1/users');
    expect(users.request.params.get('page_size')).toBe('1');
    users.flush(REPLIES['users']);
    answer({}, 'users');
    await fixture.whenStable();

    expect(tile('Vulnerabilities')).toBe('1,767');
    expect(tile('Users')).toBe('1,042');
    expect(page.querySelector('.admin-banner')?.getAttribute('alt')).toBe('');
    const labels = Array.from(page.querySelectorAll('.severity-label'), (el) =>
      el.textContent?.trim(),
    );
    expect(labels).toEqual(['critical', 'low', 'no score']);
  });

  it('should say when the catalogue has no entries', async () => {
    answer({ severity: [] });
    await fixture.whenStable();

    expect(page.querySelector('section')?.textContent).toContain('No entries yet.');
  });

  it('should leave out what the API could not send', async () => {
    for (const url of Object.values(URLS)) {
      http
        .expectOne((req) => req.url === url)
        .flush({ error: 'down' }, { status: 503, statusText: 'Service Unavailable' });
    }
    await fixture.whenStable();

    expect(tile('Vulnerabilities')).toBeUndefined();
    expect(tile('Users')).toBeUndefined();
    expect(page.querySelector('section')?.textContent).not.toContain('No entries yet.');
    expect(status()).toBe('');
  });

  it('should offer to try again for the reports that did not load', async () => {
    http
      .expectOne((req) => req.url === URLS['summary'])
      .flush({ error: 'down' }, { status: 503, statusText: 'Service Unavailable' });
    answer({}, 'summary');
    await fixture.whenStable();
    expect(page.textContent).toContain("Knight couldn't load the dashboard.");

    [...page.querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Try again')!
      .click();
    TestBed.tick();
    http.expectOne((req) => req.url === URLS['summary']).flush(REPLIES['summary']);
    await fixture.whenStable();

    expect(tile('Vulnerabilities')).toBe('1,767');
  });
});
