import { HttpParams, provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { filter, firstValueFrom } from 'rxjs';
import { Auth, User } from '../../../core/auth/auth';
import { Page } from '../../../shared/models/page';
import { UserSummary } from '../../../shared/models/user';
import { UserList } from './user-list';

describe('UserList', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;

  const admin: UserSummary = {
    _id: '6ae0e5fce82f7e034228eb10',
    username: 'admin',
    name: 'Knight Admin',
    email: 'admin@example.com',
    admin: true,
    created_at: '2026-08-26',
  };
  const aoife: UserSummary = {
    _id: '6ae0e5fce82f7e034228eb11',
    username: 'aoife',
    name: 'Aoife Murphy',
    email: 'aoife@example.com',
    admin: false,
    created_at: '2026-08-26',
  };

  function reply(results: UserSummary[], page = 1, pages = 1): Page<UserSummary> {
    return { page, page_size: 10, pages, total: results.length, results };
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'admin/users', component: UserList }]),
        {
          provide: Auth,
          useValue: {
            user: signal<User>({
              username: 'admin',
              name: 'Knight Admin',
              email: 'admin@example.com',
              admin: true,
            }),
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => http.verify());

  async function open(url: string): Promise<TestRequest> {
    await harness.navigateByUrl(url, UserList);
    TestBed.tick();
    return http.expectOne((req) => req.url === '/api/v1/users');
  }

  async function show(page: Page<UserSummary>): Promise<HTMLElement> {
    (await open('/admin/users')).flush(page);
    await harness.fixture.whenStable();
    return harness.routeNativeElement as HTMLElement;
  }

  function rows(page: HTMLElement): string[][] {
    return [...page.querySelectorAll('tbody tr')].map((tr) =>
      [...tr.querySelectorAll('td')].map((td) => td.textContent!.replace(/\s+/g, ' ').trim()),
    );
  }

  // no waiting after the press: test requests don't hold the page busy, so it would
  // settle before the reply; answer the request, then wait
  function press(id: string): void {
    harness.routeNativeElement!.querySelector<HTMLButtonElement>(`#${id}`)!.click();
  }

  async function reloadWith(page: Page<UserSummary>): Promise<void> {
    const reload = await vi.waitFor(() => http.expectOne((req) => req.url === '/api/v1/users'));
    harness.detectChanges();
    expect(harness.routeNativeElement!.querySelector('[role="status"]')?.textContent).not.toContain(
      'Loading',
    );
    reload.flush(page);
    await harness.fixture.whenStable();
  }

  function sent(request: TestRequest): string | null {
    return (request.request.body as HttpParams).get('admin');
  }

  it('should list each user with their role', async () => {
    const page = await show(reply([admin, aoife]));

    expect(page.querySelector('[role="status"]')?.textContent).toContain('2 users');
    expect(rows(page).map((row) => row.slice(0, 5))).toEqual([
      ['admin (you)', 'Knight Admin', 'admin@example.com', '2026-08-26', 'Admin'],
      ['aoife', 'Aoife Murphy', 'aoife@example.com', '2026-08-26', 'Member'],
    ]);
    const link = page.querySelector<HTMLAnchorElement>(`tbody a`)!;
    expect(link.getAttribute('href')).toBe(`/admin/users/${admin._id}`);
  });

  it('should go to the next page through the address', async () => {
    (await open('/admin/users')).flush(reply([admin, aoife], 1, 2));
    await harness.fixture.whenStable();

    const router = TestBed.inject(Router);
    const navigated = firstValueFrom(router.events.pipe(filter((e) => e instanceof NavigationEnd)));
    const buttons = [...harness.routeNativeElement!.querySelectorAll('button')];
    buttons.find((button) => button.textContent?.trim() === 'Next')!.click();
    await navigated;
    TestBed.tick();

    expect(router.url).toBe('/admin/users?page=2');
    const request = http.expectOne((req) => req.url === '/api/v1/users');
    expect(request.request.params.get('page')).toBe('2');
    request.flush(reply([aoife], 2, 2));
  });

  it('should show the API message for a page that is out of range', async () => {
    const message = 'page must be a whole number from 1 to 10000';
    (await open('/admin/users?page=99999')).flush(
      { error: message },
      { status: 400, statusText: 'Bad Request' },
    );
    await harness.fixture.whenStable();

    expect(harness.routeNativeElement?.querySelector('[role="alert"]')?.textContent).toContain(
      message,
    );
  });

  it('should make a member an admin', async () => {
    const page = await show(reply([admin, aoife]));

    press(`role-${aoife._id}`);
    const request = http.expectOne(`/api/v1/users/${aoife._id}`);
    expect(request.request.method).toBe('PATCH');
    expect(sent(request)).toBe('true');
    request.flush({ url: `http://localhost/api/v1/users/${aoife._id}`, admin: true });
    await reloadWith(reply([admin, { ...aoife, admin: true }]));

    expect(page.textContent).toContain('aoife is now an admin.');
    expect(page.querySelector(`#role-${aoife._id}`)?.textContent).toContain('Remove admin');
    expect(document.activeElement?.id).toBe(`role-${aoife._id}`);
  });

  it('should show why the API would not remove your own admin rights', async () => {
    const page = await show(reply([admin, aoife]));

    press(`role-${admin._id}`);
    const request = http.expectOne(`/api/v1/users/${admin._id}`);
    expect(sent(request)).toBe('false');
    const message = 'you cannot remove your own admin rights';
    request.flush({ error: message }, { status: 403, statusText: 'Forbidden' });
    await harness.fixture.whenStable();

    expect(page.querySelector('[role="alert"]')?.textContent).toContain(message);
    expect(page.querySelector<HTMLButtonElement>(`#role-${admin._id}`)!.disabled).toBe(false);
    expect(document.activeElement?.id).toBe(`role-${admin._id}`);
  });

  it('should delete a user once it is confirmed', async () => {
    const page = await show(reply([admin, aoife]));

    press(`delete-${aoife._id}`);
    await harness.fixture.whenStable();
    expect(page.querySelector('[role="group"]')?.textContent).toContain('Delete aoife?');
    expect(document.activeElement?.id).toBe('confirm-delete');

    press('confirm-delete');
    const request = http.expectOne(`/api/v1/users/${aoife._id}`);
    expect(request.request.method).toBe('DELETE');
    request.flush(null, { status: 204, statusText: 'No Content' });
    await reloadWith(reply([admin]));

    expect(page.textContent).toContain('Deleted aoife.');
    expect(rows(page)).toHaveLength(1);
    expect(document.activeElement?.id).toBe('users-heading');
  });

  it('should keep the user when Keep is pressed', async () => {
    const page = await show(reply([admin, aoife]));

    press(`delete-${aoife._id}`);
    await harness.fixture.whenStable();
    const keep = [...page.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Keep',
    )!;
    keep.click();
    await harness.fixture.whenStable();

    expect(page.querySelector('[role="group"]')).toBeNull();
    expect(document.activeElement?.id).toBe(`delete-${aoife._id}`);
  });

  it('should show why the API would not delete your own account', async () => {
    const page = await show(reply([admin, aoife]));

    press(`delete-${admin._id}`);
    await harness.fixture.whenStable();
    press('confirm-delete');
    // a browser takes focus off a button once it's disabled
    (document.activeElement as HTMLElement).blur();
    const message = 'you cannot delete your own account';
    http
      .expectOne(`/api/v1/users/${admin._id}`)
      .flush({ error: message }, { status: 403, statusText: 'Forbidden' });
    await harness.fixture.whenStable();

    expect(page.querySelector('[role="alert"]')?.textContent).toContain(message);
    expect(page.querySelector('[role="group"]')).not.toBeNull();
    expect(document.activeElement?.id).toBe('confirm-delete');
  });

  it('should offer to try again when the users do not load', async () => {
    (await open('/admin/users')).flush(
      { error: 'down' },
      { status: 503, statusText: 'Service Unavailable' },
    );
    await harness.fixture.whenStable();
    const page = harness.routeNativeElement as HTMLElement;
    expect(page.textContent).toContain("Knight couldn't load the users.");

    [...page.querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Try again')!
      .click();
    TestBed.tick();
    http.expectOne((req) => req.url === '/api/v1/users').flush(reply([admin, aoife]));
    await harness.fixture.whenStable();

    expect(rows(page).length).toBe(2);
  });
});
