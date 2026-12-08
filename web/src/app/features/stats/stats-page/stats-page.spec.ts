import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { StatsPage } from './stats-page';

describe('StatsPage', () => {
  let fixture: ComponentFixture<StatsPage>;
  let http: HttpTestingController;

  const REPLIES: Record<string, object> = {
    vendors: [
      { vendor: 'Microsoft', count: 390 },
      { vendor: 'Cisco', count: 102 },
      { vendor: 'Apple', count: 95 },
    ],
    cwes: [
      { cwe: 'CWE-20', count: 119 },
      { cwe: 'NVD-CWE-Other', count: 40 },
    ],
    severity: [
      { severity: 'low', count: 10 },
      { severity: 'high', count: 926 },
      { severity: 'critical', count: 623 },
      { severity: 'no score', count: 5 },
    ],
    timeline: [
      { year: 2021, added: 311, ransomware: 84 },
      { year: 2022, added: 555, ransomware: 132 },
      { year: 2023, added: 187, ransomware: 0 },
    ],
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [StatsPage],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(StatsPage);
  });

  afterEach(() => http.verify());

  // answers every report the page asks for, with the replies above unless given
  async function show(replies: Record<string, object> = {}): Promise<HTMLElement> {
    TestBed.tick();
    for (const [report, reply] of Object.entries({ ...REPLIES, ...replies })) {
      http.expectOne((req) => req.url === `/api/v1/stats/${report}`).flush(reply);
    }
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  // template line breaks leave runs of spaces in the text
  function rows(page: HTMLElement, heading: string): string[] {
    const items = page.querySelectorAll(`[aria-labelledby="${heading}"] li`);
    return [...items].map((li) => li.textContent!.replace(/\s+/g, ' ').trim());
  }

  function widths(page: HTMLElement, heading: string): string[] {
    const bars = page.querySelectorAll(`[aria-labelledby="${heading}"] rect`);
    return [...bars].map((rect) => rect.getAttribute('width')!);
  }

  it.each(Object.keys(REPLIES))(
    'should say it is loading until the %s report arrives',
    async (last) => {
      TestBed.tick();
      for (const [report, reply] of Object.entries(REPLIES)) {
        if (report !== last) {
          http.expectOne((req) => req.url === `/api/v1/stats/${report}`).flush(reply);
        }
      }
      // whenStable would wait for the last reply, so let the others land and render now
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
      const page = fixture.nativeElement as HTMLElement;
      expect(page.querySelector('[role="status"]')?.textContent).toContain('Loading…');

      http.expectOne((req) => req.url === `/api/v1/stats/${last}`).flush(REPLIES[last]);
      await fixture.whenStable();
      expect(page.querySelector('[role="status"]')?.textContent?.trim()).toBe('');
    },
  );

  it('should ask for the top 10 of each', async () => {
    TestBed.tick();
    const vendors = http.expectOne((req) => req.url === '/api/v1/stats/vendors');
    const cwes = http.expectOne((req) => req.url === '/api/v1/stats/cwes');

    expect(vendors.request.params.get('top')).toBe('10');
    expect(cwes.request.params.get('top')).toBe('10');
    vendors.flush([]);
    cwes.flush([]);
    http.expectOne('/api/v1/stats/severity').flush([]);
    http.expectOne('/api/v1/stats/timeline').flush([]);
    await fixture.whenStable();
  });

  it('should draw a bar for each vendor, as a share of the longest', async () => {
    const page = await show();

    expect(rows(page, 'vendors-heading')).toEqual([
      'Microsoft, 390 entries',
      'Cisco, 102 entries',
      'Apple, 95 entries',
    ]);
    expect(widths(page, 'vendors-heading')).toEqual([
      '100%',
      `${(102 / 390) * 100}%`,
      `${(95 / 390) * 100}%`,
    ]);
    // the numbers are text, so screen readers skip the drawing
    expect(page.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('should draw a bar for each weakness and link it to MITRE', async () => {
    const page = await show();

    expect(rows(page, 'cwes-heading')).toEqual([
      'CWE-20, 119 entries',
      'NVD-CWE-Other, 40 entries',
    ]);
    expect(widths(page, 'cwes-heading')).toEqual(['100%', `${(40 / 119) * 100}%`]);
    const links = page.querySelectorAll<HTMLAnchorElement>('[aria-labelledby="cwes-heading"] a');
    expect(links).toHaveLength(1);
    expect(links[0].href).toBe('https://cwe.mitre.org/data/definitions/20.html');
  });

  it('should draw the severities strongest first, in their colours', async () => {
    const page = await show();

    expect(rows(page, 'severity-heading')).toEqual([
      'critical, 623 entries',
      'high, 926 entries',
      'low, 10 entries',
      'no score, 5 entries',
    ]);
    expect(widths(page, 'severity-heading')).toEqual([
      `${(623 / 926) * 100}%`,
      '100%',
      `${(10 / 926) * 100}%`,
      `${(5 / 926) * 100}%`,
    ]);
    const bars = page.querySelectorAll<SVGRectElement>('[aria-labelledby="severity-heading"] rect');
    expect(bars[0].style.fill).toBe('rgb(255, 107, 107)');
  });

  it('should link each band the list can filter by', async () => {
    const page = await show();

    const links = page.querySelectorAll<HTMLAnchorElement>(
      '[aria-labelledby="severity-heading"] a',
    );
    expect([...links].map((link) => link.getAttribute('href'))).toEqual([
      '/vulnerabilities?severity=critical',
      '/vulnerabilities?severity=high',
      '/vulnerabilities?severity=low',
    ]);
  });

  it('should list each year with its entries and those used in ransomware', async () => {
    const page = await show();

    const cells = [...page.querySelectorAll('[aria-labelledby="timeline-heading"] tbody tr')].map(
      (row) => [...row.children].map((cell) => cell.textContent!.trim()),
    );
    expect(cells).toEqual([
      ['2021', '311', '84'],
      ['2022', '555', '132'],
      ['2023', '187', '0'],
    ]);
  });

  it("should draw each year's bar with its ransomware part", async () => {
    const page = await show();

    const bars = page.querySelectorAll('[aria-labelledby="timeline-heading"] svg');
    const parts = (bar: Element, part: string) =>
      bar.querySelector(`.${part}`)?.getAttribute('width');
    expect(parts(bars[0], 'bar-other')).toBe(`${(311 / 555) * 100}%`);
    expect(parts(bars[0], 'bar-ransomware')).toBe(`${(84 / 555) * 100}%`);
    expect(bars[0].querySelector('.bar-gap')?.getAttribute('x')).toBe(`${(84 / 555) * 100}%`);
    expect(parts(bars[1], 'bar-other')).toBe('100%');
    // no ransomware, so no cyan part and no gap
    expect(bars[2].querySelectorAll('rect')).toHaveLength(1);
  });

  it('should show thousands with a separator', async () => {
    const page = await show({ vendors: [{ vendor: 'Microsoft', count: 1234 }] });

    expect(rows(page, 'vendors-heading')).toEqual(['Microsoft, 1,234 entries']);
  });

  it('should say so when the catalogue is empty', async () => {
    const page = await show({ vendors: [], cwes: [], severity: [], timeline: [] });

    expect(rows(page, 'vendors-heading')).toEqual(['No entries yet.']);
    expect(rows(page, 'cwes-heading')).toEqual(['No entries yet.']);
    expect(rows(page, 'severity-heading')).toEqual(['No entries yet.']);
    expect(page.querySelector('[aria-labelledby="timeline-heading"] tbody')?.textContent).toContain(
      'No entries yet.',
    );
  });

  it('should offer to try again for the reports that did not load', async () => {
    TestBed.tick();
    for (const [report, reply] of Object.entries(REPLIES)) {
      const request = http.expectOne((req) => req.url === `/api/v1/stats/${report}`);
      if (report === 'cwes') {
        request.flush({ error: 'down' }, { status: 503, statusText: 'Service Unavailable' });
      } else {
        request.flush(reply);
      }
    }
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.textContent).toContain("Knight couldn't load the statistics.");

    [...page.querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Try again')!
      .click();
    TestBed.tick();
    http.expectOne((req) => req.url === '/api/v1/stats/cwes').flush(REPLIES['cwes']);
    await fixture.whenStable();

    expect(rows(page, 'cwes-heading').length).toBe(2);
    expect(page.textContent).not.toContain('Try again');
  });
});
