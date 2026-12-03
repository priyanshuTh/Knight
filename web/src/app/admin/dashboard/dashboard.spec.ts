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

  it('should show the totals and the severities strongest first', async () => {
    http
      .expectOne('/api/v1/stats/summary')
      .flush({ total: 1767, ransomware: 300, average_cvss: 8.1, newest: [] });
    http.expectOne('/api/v1/stats/severity').flush([
      { severity: 'low', count: 10 },
      { severity: 'critical', count: 623 },
      { severity: 'no score', count: 5 },
    ]);
    await fixture.whenStable();

    const page = fixture.nativeElement as HTMLElement;
    expect(page.textContent).toContain('1,767');
    const labels = Array.from(page.querySelectorAll('.severity-label'), (el) =>
      el.textContent?.trim(),
    );
    expect(labels).toEqual(['critical', 'low', 'no score']);
  });
});
