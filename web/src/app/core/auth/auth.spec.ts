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
});
