import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ExposureRow } from '../../shared/models/exposure';
import { Page } from '../../shared/models/page';
import { Auth, User } from '../auth/auth';
import { OverdueCount } from './overdue-count';

describe('OverdueCount', () => {
  const user = signal<User | null>(null);
  const member: User = {
    username: 'aoife',
    name: 'Aoife',
    email: 'aoife@example.com',
    admin: false,
  };
  const EXPOSURE = '/api/v1/users/me/exposure';
  let http: HttpTestingController;
  let count: OverdueCount;

  beforeEach(() => {
    user.set(null);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Auth, useValue: { user } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    count = TestBed.inject(OverdueCount);
  });

  afterEach(() => http.verify());

  function reply(total: number): Page<ExposureRow> {
    return { page: 1, page_size: 1, pages: total, total, results: [] };
  }

  async function answer(total: number): Promise<void> {
    TestBed.tick();
    const request = http.expectOne((req) => req.url === EXPOSURE);
    expect(request.request.params.get('overdue')).toBe('true');
    expect(request.request.params.get('page_size')).toBe('1');
    request.flush(reply(total));
    await TestBed.inject(ApplicationRef).whenStable();
  }

  it('should ask nothing for a guest', () => {
    TestBed.tick();

    http.expectNone((req) => req.url === EXPOSURE);
    expect(count.total()).toBe(0);
  });

  it("should count a member's overdue rows", async () => {
    user.set(member);
    await answer(3);

    expect(count.total()).toBe(3);
  });

  it('should count again when asked', async () => {
    user.set(member);
    await answer(3);

    count.recount();
    await answer(2);
    expect(count.total()).toBe(2);
  });

  it('should forget the count on logging out', async () => {
    user.set(member);
    await answer(3);

    user.set(null);
    TestBed.tick();
    expect(count.total()).toBe(0);
  });
});
