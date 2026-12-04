import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { filter, firstValueFrom } from 'rxjs';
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

  it('should list each user with their role', async () => {
    const page = await show(reply([admin, aoife]));

    expect(page.querySelector('[role="status"]')?.textContent).toContain('2 users');
    expect(rows(page)).toEqual([
      ['admin', 'Knight Admin', 'admin@example.com', '2026-08-26', 'Admin'],
      ['aoife', 'Aoife Murphy', 'aoife@example.com', '2026-08-26', 'Member'],
    ]);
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
});
