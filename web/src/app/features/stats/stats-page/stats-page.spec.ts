import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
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
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [StatsPage],
      providers: [provideHttpClient(), provideHttpClientTesting()],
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

  it('should show thousands with a separator', async () => {
    const page = await show({ vendors: [{ vendor: 'Microsoft', count: 1234 }] });

    expect(rows(page, 'vendors-heading')).toEqual(['Microsoft, 1,234 entries']);
  });

  it('should say so when the catalogue is empty', async () => {
    const page = await show({ vendors: [], cwes: [] });

    expect(rows(page, 'vendors-heading')).toEqual(['No entries yet.']);
    expect(rows(page, 'cwes-heading')).toEqual(['No entries yet.']);
  });
});
