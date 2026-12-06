import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Auth } from './auth';

describe('Auth', () => {
  let auth: Auth;
  let http: HttpTestingController;

  const aoife = { username: 'aoife', name: 'Aoife', email: 'aoife@example.com', admin: false };

  function logIn(password = 'a-long-enough-password') {
    auth.login('aoife', password).subscribe();
    const login = http.expectOne('/api/v1/auth/login');
    login.flush({ token: 'access', refresh_token: 'refresh' });
    http.expectOne('/api/v1/auth/me').flush(aoife);
    return login;
  }

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    auth = TestBed.inject(Auth);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('should send the password as UTF-8 Basic Auth', () => {
    const login = logIn('café-au-lait-every-day');
    expect(login.request.headers.get('Authorization')).toBe(
      'Basic YW9pZmU6Y2Fmw6ktYXUtbGFpdC1ldmVyeS1kYXk=',
    );
  });

  it('should keep the token, the refresh token and the user', () => {
    logIn();
    expect(auth.token()).toBe('access');
    expect(sessionStorage.getItem('knight.refresh_token')).toBe('refresh');
    expect(auth.user()?.username).toBe('aoife');
    expect(auth.isAdmin()).toBe(false);
  });

  it('should forget everything on logout', () => {
    logIn();
    auth.logout();
    http.expectOne('/api/v1/auth/logout').flush({ message: 'you are logged out' });
    expect(auth.token()).toBeNull();
    expect(auth.user()).toBeNull();
    expect(sessionStorage.getItem('knight.refresh_token')).toBeNull();
  });

  it('should forget everything on logout even when the API fails', () => {
    logIn();
    auth.logout();
    http
      .expectOne('/api/v1/auth/logout')
      .flush(
        { error: 'the database is not available, try again later' },
        { status: 503, statusText: 'Service Unavailable' },
      );
    expect(auth.token()).toBeNull();
    expect(auth.user()).toBeNull();
    expect(sessionStorage.getItem('knight.refresh_token')).toBeNull();
  });

  it('should restore the session from the saved refresh token', () => {
    sessionStorage.setItem('knight.refresh_token', 'old-refresh');
    auth.restore().subscribe();

    const refresh = http.expectOne('/api/v1/auth/refresh');
    expect(refresh.request.body.get('refresh_token')).toBe('old-refresh');
    refresh.flush({ token: 'access', refresh_token: 'new-refresh' });
    http.expectOne('/api/v1/auth/me').flush(aoife);

    expect(auth.token()).toBe('access');
    expect(sessionStorage.getItem('knight.refresh_token')).toBe('new-refresh');
    expect(auth.user()?.username).toBe('aoife');
  });

  it('should not call the API when no session is saved', () => {
    auth.restore().subscribe();
    http.expectNone('/api/v1/auth/refresh');
    expect(auth.user()).toBeNull();
  });

  it('should refuse to refresh without asking the API when no session is saved', () => {
    const error = vi.fn();
    auth.refresh().subscribe({ error });
    http.expectNone('/api/v1/auth/refresh');
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('should forget a refresh token the API rejects', () => {
    sessionStorage.setItem('knight.refresh_token', 'used');
    const next = vi.fn();
    const error = vi.fn();
    auth.restore().subscribe({ next, error });

    const refresh = http.expectOne('/api/v1/auth/refresh');
    refresh.flush({ error: 'expired' }, { status: 401, statusText: 'Unauthorized' });

    expect(next).toHaveBeenCalledWith(null);
    expect(error).not.toHaveBeenCalled();
    expect(sessionStorage.getItem('knight.refresh_token')).toBeNull();
  });

  it('should register, then log the new user in', () => {
    const account = { ...aoife, password: 'a-long-enough-password' };
    auth.register(account).subscribe();

    const registration = http.expectOne('/api/v1/auth/register');
    expect(registration.request.body.keys()).toEqual(['name', 'username', 'email', 'password']);
    expect(registration.request.body.get('email')).toBe('aoife@example.com');
    registration.flush({ message: 'registered' }, { status: 201, statusText: 'Created' });
    http.expectOne('/api/v1/auth/login').flush({ token: 'access', refresh_token: 'refresh' });
    http.expectOne('/api/v1/auth/me').flush(aoife);

    expect(auth.user()?.username).toBe('aoife');
  });

  it('should keep the new tokens after a password change', () => {
    logIn();
    const done = vi.fn();
    auth.changePassword('a-long-enough-password', 'another-long-password').subscribe(done);

    const change = http.expectOne('/api/v1/auth/me/password');
    expect(change.request.method).toBe('PUT');
    expect(change.request.body.get('current_password')).toBe('a-long-enough-password');
    expect(change.request.body.get('new_password')).toBe('another-long-password');
    change.flush({ token: 'new-access', refresh_token: 'new-refresh', message: 'changed' });

    expect(done).toHaveBeenCalledOnce();
    expect(auth.token()).toBe('new-access');
    expect(sessionStorage.getItem('knight.refresh_token')).toBe('new-refresh');
    expect(auth.user()?.username).toBe('aoife');
  });

  it('should keep the old tokens when a password change fails', () => {
    logIn();
    auth.changePassword('wrong-password-here', 'another-long-password').subscribe({
      error: () => undefined,
    });

    http
      .expectOne('/api/v1/auth/me/password')
      .flush({ error: 'your current password is wrong' }, { status: 403, statusText: 'Forbidden' });

    expect(auth.token()).toBe('access');
    expect(sessionStorage.getItem('knight.refresh_token')).toBe('refresh');
  });

  it('should share one refresh between callers', () => {
    sessionStorage.setItem('knight.refresh_token', 'old-refresh');
    const tokens: string[] = [];
    auth.refresh().subscribe((token) => tokens.push(token));
    auth.refresh().subscribe((token) => tokens.push(token));

    const refresh = http.expectOne('/api/v1/auth/refresh');
    refresh.flush({ token: 'access', refresh_token: 'new-refresh' });

    expect(tokens).toEqual(['access', 'access']);
  });
});
