import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { OverdueCount } from '../../../core/exposure/overdue-count';
import { Fix } from '../../../shared/models/exposure';
import { FixedList } from './fixed-list';

describe('FixedList', () => {
  let fixture: ComponentFixture<FixedList>;
  let http: HttpTestingController;

  const log4shell: Fix = { cve_id: 'CVE-2021-44228', fixed_on: '2026-11-04' };
  const citrixBleed: Fix = { cve_id: 'CVE-2023-4966', fixed_on: '2026-11-20' };

  // the header's count of overdue rows
  const recount = vi.fn();

  beforeEach(async () => {
    recount.mockClear();
    await TestBed.configureTestingModule({
      imports: [FixedList],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: OverdueCount, useValue: { recount } },
      ],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(FixedList);
  });

  afterEach(() => http.verify());

  async function load(fixes: Fix[]): Promise<HTMLElement> {
    TestBed.tick();
    http.expectOne('/api/v1/users/me/fixed').flush(fixes);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  // no waiting after the press: test requests don't hold the page busy, so it would
  // settle before the reply; answer the request, then wait
  function press(page: HTMLElement, label: string): void {
    const buttons = [...page.querySelectorAll('button')];
    buttons.find((button) => button.textContent?.trim().startsWith(label))!.click();
  }

  async function reloadWith(page: HTMLElement, fixes: Fix[]): Promise<void> {
    const reload = await vi.waitFor(() => http.expectOne('/api/v1/users/me/fixed'));
    fixture.detectChanges();
    expect(page.querySelector('[role="status"]')?.textContent).not.toContain('Loading');
    reload.flush(fixes);
    await fixture.whenStable();
  }

  it('should list the fixes, newest first', async () => {
    const page = await load([log4shell, citrixBleed]);

    const rows = [...page.querySelectorAll('tbody tr')].map((tr) =>
      [...tr.querySelectorAll('td')].map((td) => td.textContent!.replace(/\s+/g, ' ').trim()),
    );
    expect(rows).toEqual([
      ['CVE-2023-4966', '2026-11-20', 'Unmark CVE-2023-4966 as fixed'],
      ['CVE-2021-44228', '2026-11-04', 'Unmark CVE-2021-44228 as fixed'],
    ]);
    const link = page.querySelector<HTMLAnchorElement>('tbody a')!;
    expect(link.getAttribute('href')).toBe('/vulnerabilities/CVE-2023-4966');
  });

  it('should say so when nothing is marked as fixed', async () => {
    const page = await load([]);

    expect(page.querySelector('table')).toBeNull();
    expect(page.textContent).toContain("You haven't marked anything as fixed yet.");
    expect(page.querySelector('app-empty-state a')?.getAttribute('href')).toBe('/my/exposure');
  });

  it('should unmark a fix and fetch the list again', async () => {
    const page = await load([log4shell]);

    press(page, 'Unmark');
    fixture.detectChanges();
    expect(page.querySelector('tbody button')?.classList).toContain('sending');
    const request = http.expectOne('/api/v1/users/me/fixed/CVE-2021-44228');
    expect(request.request.method).toBe('DELETE');
    request.flush(null, { status: 204, statusText: 'No Content' });
    await reloadWith(page, []);

    expect(page.querySelector('[role="status"]')?.textContent).toContain(
      'CVE-2021-44228 is no longer marked as fixed.',
    );
    expect(page.querySelector('table')).toBeNull();
    expect(document.activeElement?.id).toBe('fixed-heading');
    expect(recount).toHaveBeenCalledTimes(1);
  });

  it('should show why the API would not unmark it', async () => {
    const page = await load([log4shell]);

    const button = page.querySelector<HTMLButtonElement>('tbody button')!;
    button.focus();
    button.click();
    // a browser takes focus off a button once it's disabled
    button.blur();
    const message = 'CVE-2021-44228 is not on your fixed list';
    http
      .expectOne('/api/v1/users/me/fixed/CVE-2021-44228')
      .flush({ error: message }, { status: 404, statusText: 'Not Found' });
    await fixture.whenStable();

    expect(page.querySelector('[role="alert"]')?.textContent).toContain(message);
    expect(button.disabled).toBe(false);
    expect(document.activeElement).toBe(button);
  });

  it('should offer to try again when the list does not load', async () => {
    TestBed.tick();
    http
      .expectOne('/api/v1/users/me/fixed')
      .flush({ error: 'down' }, { status: 503, statusText: 'Service Unavailable' });
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.textContent).toContain("Knight couldn't load what you've marked as fixed.");

    press(page, 'Try again');
    await load([log4shell]);

    expect(page.querySelectorAll('tbody tr').length).toBe(1);
  });

  it('should filter the fixes by CVE ID or date', async () => {
    const page = await load([log4shell, citrixBleed]);
    const box = page.querySelector<HTMLInputElement>('#fixed-filter')!;
    const filter = async (text: string) => {
      box.value = text;
      box.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    };

    await filter('2023');
    expect([...page.querySelectorAll('tbody a.cve')].map((a) => a.textContent)).toEqual([
      'CVE-2023-4966',
    ]);
    expect(page.querySelector('app-list-filter [role="status"]')?.textContent?.trim()).toBe(
      'Showing 1 of 2',
    );
    await filter('11-04');
    expect([...page.querySelectorAll('tbody a.cve')].map((a) => a.textContent)).toEqual([
      'CVE-2021-44228',
    ]);
    await filter('CVE-1999');
    expect(page.querySelector('table')).toBeNull();
    expect(page.querySelector('app-empty-state')?.textContent).toContain(
      'Nothing marked as fixed matches “CVE-1999”.',
    );
  });
});
