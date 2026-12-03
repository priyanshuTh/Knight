import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { errorInterceptor } from './error-interceptor';
import { ErrorMessage } from './error-message';

describe('errorInterceptor', () => {
  let client: HttpClient;
  let http: HttpTestingController;
  let errorMessage: ErrorMessage;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    });
    client = TestBed.inject(HttpClient);
    http = TestBed.inject(HttpTestingController);
    errorMessage = TestBed.inject(ErrorMessage);
  });

  afterEach(() => http.verify());

  // the caller still gets the error, so swallow it here
  const get = (url: string) => client.get(url).subscribe({ error: () => undefined });

  it("should show the API's message for a server fault", () => {
    const unavailable = { status: 503, statusText: 'Service Unavailable' };
    get('/api/v1/stats/summary');
    const request = http.expectOne('/api/v1/stats/summary');
    request.flush({ error: 'the database is not available, try again later' }, unavailable);

    expect(errorMessage.text()).toBe('the database is not available, try again later');
  });

  it('should say Knight is not answering when there is no reply', () => {
    get('/api/v1/stats/summary');
    http.expectOne('/api/v1/stats/summary').error(new ProgressEvent('error'));

    expect(errorMessage.text()).toBe('Knight is not answering, so try again in a moment');
  });

  it('should leave a 4xx to the page', () => {
    const badRequest = { status: 400, statusText: 'Bad Request' };
    get('/api/v1/vulnerabilities/not-a-cve');
    const request = http.expectOne('/api/v1/vulnerabilities/not-a-cve');
    request.flush({ error: 'a CVE ID looks like CVE-2021-44228' }, badRequest);

    expect(errorMessage.text()).toBe('');
  });
});
