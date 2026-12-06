import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Dashboard } from './dashboard';

describe('Dashboard', () => {
  let fixture: ComponentFixture<Dashboard>;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Dashboard],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(Dashboard);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  // the number under a tile's label
  function tile(page: HTMLElement, label: string): string | undefined {
    const labels = [...page.querySelectorAll('.knight-panel p:first-child')];
    return (
      labels.find((p) => p.textContent === label)?.nextElementSibling?.textContent ?? undefined
    );
  }

  it('should show the totals and the severities strongest first', async () => {
    http
      .expectOne('/api/v1/stats/summary')
      .flush({ total: 1767, ransomware: 300, average_cvss: 8.1, newest: [] });
    http.expectOne('/api/v1/stats/severity').flush([
      { severity: 'low', count: 10 },
      { severity: 'critical', count: 623 },
      { severity: 'no score', count: 5 },
    ]);
    const users = http.expectOne((req) => req.url === '/api/v1/users');
    expect(users.request.params.get('page_size')).toBe('1');
    users.flush({ page: 1, page_size: 1, pages: 1042, total: 1042, results: [] });
    await fixture.whenStable();

    const page = fixture.nativeElement as HTMLElement;
    expect(tile(page, 'Vulnerabilities')).toBe('1,767');
    expect(tile(page, 'Users')).toBe('1,042');
    expect(page.querySelector('.admin-banner')?.getAttribute('alt')).toBe('');
    const labels = Array.from(page.querySelectorAll('.severity-label'), (el) =>
      el.textContent?.trim(),
    );
    expect(labels).toEqual(['critical', 'low', 'no score']);
  });
});
