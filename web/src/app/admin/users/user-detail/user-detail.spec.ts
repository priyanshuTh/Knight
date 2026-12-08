import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { UserRecord } from '../../../shared/models/user';
import { UserDetail } from './user-detail';

describe('UserDetail', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;

  const aoife: UserRecord = {
    _id: '6ae0e5fce82f7e034228eb11',
    username: 'aoife',
    name: 'Aoife Murphy',
    email: 'aoife@example.com',
    admin: false,
    created_at: '2026-08-26',
    email_alerts: true,
    assets: [
      {
        _id: '6ae0e5fce82f7e034228eb01',
        vendor: 'Apache',
        product: 'Log4j2',
        version: '2.14.1',
        importance: 3,
        internet_facing: true,
        added_on: '2026-10-25',
      },
    ],
    fixed: [{ cve_id: 'CVE-2021-44228', fixed_on: '2026-11-04' }],
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(
          [{ path: 'admin/users/:userId', component: UserDetail }],
          withComponentInputBinding(),
        ),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => http.verify());

  async function open(user: UserRecord | null): Promise<HTMLElement> {
    await harness.navigateByUrl(`/admin/users/${aoife._id}`, UserDetail);
    TestBed.tick();
    const request = http.expectOne(`/api/v1/users/${aoife._id}`);
    if (user) {
      request.flush(user);
    } else {
      request.flush(
        { error: `there is no user ${aoife._id}` },
        { status: 404, statusText: 'Not Found' },
      );
    }
    await harness.fixture.whenStable();
    return harness.routeNativeElement as HTMLElement;
  }

  function facts(page: HTMLElement): string[] {
    return [...page.querySelectorAll('dd')].map((dd) => dd.textContent!.trim());
  }

  it('should show the user, their software and what they fixed', async () => {
    const page = await open(aoife);

    expect(page.querySelector('h1')?.textContent).toBe('aoife');
    expect(facts(page)).toEqual([
      'Aoife Murphy',
      'aoife@example.com',
      '2026-08-26',
      'Member',
      'On',
    ]);
    const cells = [...page.querySelectorAll('tbody td')].map((td) => td.textContent!.trim());
    expect(cells).toEqual(['Apache', 'Log4j2', '2.14.1', 'High', 'Yes', '2026-10-25']);
    const fix = page.querySelector<HTMLAnchorElement>('li a')!;
    expect(fix.getAttribute('href')).toBe('/vulnerabilities/CVE-2021-44228');
    expect(fix.parentElement!.textContent).toContain('on 2026-11-04');
  });

  it('should say when there is no software or fix yet', async () => {
    const page = await open({ ...aoife, admin: true, email_alerts: false, assets: [], fixed: [] });

    expect(facts(page).slice(3)).toEqual(['Admin', 'Off']);
    expect(page.querySelector('table')).toBeNull();
    expect(page.textContent).toContain('No software yet.');
    expect(page.textContent).toContain('Nothing marked as fixed.');
  });

  it('should count alert emails as on for an account older than them', async () => {
    const older: UserRecord = { ...aoife };
    delete older.email_alerts;
    const page = await open(older);

    expect(facts(page)[4]).toBe('On');
  });

  it('should show the API message for a user that does not exist', async () => {
    const page = await open(null);

    expect(page.querySelector('h1')?.textContent).toBe('User');
    expect(page.querySelector('[role="alert"]')?.textContent).toContain(
      `there is no user ${aoife._id}`,
    );
  });

  it('should offer to try again when the user does not load', async () => {
    await harness.navigateByUrl(`/admin/users/${aoife._id}`, UserDetail);
    TestBed.tick();
    http
      .expectOne(`/api/v1/users/${aoife._id}`)
      .flush({ error: 'down' }, { status: 503, statusText: 'Service Unavailable' });
    await harness.fixture.whenStable();
    const page = harness.routeNativeElement as HTMLElement;
    expect(page.textContent).toContain("Knight couldn't load this user.");

    [...page.querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Try again')!
      .click();
    TestBed.tick();
    http.expectOne(`/api/v1/users/${aoife._id}`).flush(aoife);
    await harness.fixture.whenStable();

    expect(page.querySelector('h1')?.textContent).toBe('aoife');
  });
});
