import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Auth } from './auth';
import { tokenInterceptor } from './token-interceptor';

describe('tokenInterceptor', () => {
  let client: HttpClient;
  let http: HttpTestingController;
  let token: string | null;

  beforeEach(() => {
    token = 'access';
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([tokenInterceptor])),
        provideHttpClientTesting(),
        { provide: Auth, useValue: { token: () => token } },
      ],
    });
    client = TestBed.inject(HttpClient);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('should add the token to API requests', () => {
    client.get('/api/v1/auth/me').subscribe();
    const request = http.expectOne('/api/v1/auth/me');
    expect(request.request.headers.get('x-access-token')).toBe('access');
    request.flush({});
  });

  it('should never send the token to another site', () => {
    client.get('https://example.com/data').subscribe();
    const request = http.expectOne('https://example.com/data');
    expect(request.request.headers.has('x-access-token')).toBe(false);
    request.flush({});
  });

  it('should send no token when nobody is logged in', () => {
    token = null;
    client.get('/api/v1/vulnerabilities').subscribe();
    const request = http.expectOne('/api/v1/vulnerabilities');
    expect(request.request.headers.has('x-access-token')).toBe(false);
    request.flush({});
  });
});
