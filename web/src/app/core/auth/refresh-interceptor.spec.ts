import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { Auth } from './auth';
import { refreshInterceptor } from './refresh-interceptor';
import { tokenInterceptor } from './token-interceptor';

describe('refreshInterceptor', () => {
  let client: HttpClient;
  let http: HttpTestingController;
  let refresh: ReturnType<typeof vi.fn>;

  const expired = { error: 'your token has expired, so log in again' };
  const unauthorized = { status: 401, statusText: 'Unauthorized' };

  beforeEach(() => {
    refresh = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([tokenInterceptor, refreshInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: Auth, useValue: { token: () => 'old', refresh } },
      ],
    });
    client = TestBed.inject(HttpClient);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('should refresh an expired token and repeat the request', () => {
    refresh.mockReturnValue(of('new'));
    let body: unknown;
    client.get('/api/v1/auth/me').subscribe((value) => (body = value));

    http.expectOne('/api/v1/auth/me').flush(expired, unauthorized);
    const retry = http.expectOne('/api/v1/auth/me');
    expect(retry.request.headers.get('x-access-token')).toBe('new');
    retry.flush({ username: 'aoife' });

    expect(body).toEqual({ username: 'aoife' });
  });

  it('should not refresh after a wrong password', () => {
    let status = 0;
    client.post('/api/v1/auth/login', null).subscribe({ error: (err) => (status = err.status) });

    const login = http.expectOne('/api/v1/auth/login');
    login.flush({ error: 'wrong username or password' }, unauthorized);

    expect(refresh).not.toHaveBeenCalled();
    expect(status).toBe(401);
  });

  it('should send the user to log in when the refresh fails', () => {
    refresh.mockReturnValue(throwError(() => new Error('refresh failed')));
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    let status = 0;
    client.get('/api/v1/auth/me').subscribe({ error: (err) => (status = err.status) });

    http.expectOne('/api/v1/auth/me').flush(expired, unauthorized);

    expect(navigate).toHaveBeenCalledWith(['/login'], { queryParams: { returnUrl: '/' } });
    expect(status).toBe(401);
  });
});
