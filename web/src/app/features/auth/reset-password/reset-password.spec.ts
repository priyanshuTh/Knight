import { Location } from '@angular/common';
import { HttpParams, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideLocationMocks } from '@angular/common/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ResetPassword } from './reset-password';

describe('ResetPassword', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  const RESET = '/api/v1/auth/reset-password';
  const PASSWORD = 'four random words here';

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideLocationMocks(),
        provideRouter([{ path: 'reset-password', component: ResetPassword }]),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => http.verify());

  async function open(url: string, state?: { email: string }): Promise<HTMLElement> {
    await TestBed.inject(Router).navigateByUrl(url, { state });
    await harness.fixture.whenStable();
    return harness.routeNativeElement as HTMLElement;
  }

  async function type(page: HTMLElement, id: string, text: string): Promise<void> {
    const input = page.querySelector<HTMLInputElement>(`#${id}`)!;
    input.value = text;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    await harness.fixture.whenStable();
  }

  function send(page: HTMLElement): void {
    page.querySelector<HTMLButtonElement>('#reset-password')!.click();
    // a browser draws the sending form before any reply can come
    harness.fixture.detectChanges();
  }

  // the reply is handled a few steps after it lands, so let those run, then wait
  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve));
    await harness.fixture.whenStable();
  }

  function errorFor(page: HTMLElement, id: string): string {
    return page.querySelector(`#${id}-error`)!.textContent!.trim();
  }

  it('should take the token from a link out of the address bar', async () => {
    const page = await open('/reset-password#token=the-secret-from-the-link');

    expect(TestBed.inject(Location).path(true)).toBe('/reset-password');
    expect(page.querySelector('#reset-email')).toBeNull();
    expect(page.querySelector('#reset-code')).toBeNull();
    expect(page.textContent).toContain('Need a new link?');
  });

  it('should send the token with the new password', async () => {
    const page = await open('/reset-password#token=the-secret-from-the-link');

    await type(page, 'reset-new-password', PASSWORD);
    await type(page, 'reset-again', PASSWORD);
    send(page);
    const request = http.expectOne(RESET);
    const body = request.request.body as HttpParams;
    expect(body.keys()).toEqual(['token', 'password']);
    expect(body.get('token')).toBe('the-secret-from-the-link');
    expect(body.get('password')).toBe(PASSWORD);
    request.flush({ message: 'your password is changed, so log in with the new one' });
    await settle();

    expect(page.querySelector('[role="status"]')?.textContent).toContain(
      'Your password is changed',
    );
    expect(page.querySelector('[role="status"] a')?.getAttribute('href')).toBe('/login');
    expect(page.querySelector('form')).toBeNull();
    expect(document.activeElement?.id).toBe('reset-heading');
  });

  it('should show why a link was refused', async () => {
    const page = await open('/reset-password#token=used-already');

    await type(page, 'reset-new-password', PASSWORD);
    await type(page, 'reset-again', PASSWORD);
    page.querySelector<HTMLButtonElement>('#reset-password')!.focus();
    send(page);
    // a browser takes focus off a button once it is disabled
    page.querySelector<HTMLButtonElement>('#reset-password')!.blur();
    const wrong = 'that link is wrong, used or has expired, so ask for a new one';
    http.expectOne(RESET).flush({ error: wrong }, { status: 400, statusText: 'Bad Request' });
    await settle();

    expect(page.querySelector('[role="alert"]')?.textContent).toContain(wrong);
    expect(page.querySelector('a[href="/forgot-password"]')).not.toBeNull();
    expect(document.activeElement?.id).toBe('reset-password');
  });

  it('should fill in the email the forgot password page passed on', async () => {
    const page = await open('/reset-password', { email: 'aoife@knight.test' });

    expect(page.querySelector<HTMLInputElement>('#reset-email')!.value).toBe('aoife@knight.test');
    expect(page.textContent).toContain('Need a new code?');
  });

  it('should send the email, code and new password', async () => {
    const page = await open('/reset-password', { email: 'aoife@knight.test' });

    await type(page, 'reset-code', '042917');
    await type(page, 'reset-new-password', PASSWORD);
    await type(page, 'reset-again', PASSWORD);
    send(page);
    const request = http.expectOne(RESET);
    const body = request.request.body as HttpParams;
    expect(body.keys()).toEqual(['email', 'code', 'password']);
    expect(body.get('email')).toBe('aoife@knight.test');
    expect(body.get('code')).toBe('042917');
    request.flush({ message: 'your password is changed, so log in with the new one' });
    await settle();

    expect(page.querySelector('[role="status"]')?.textContent).toContain(
      'Your password is changed',
    );
  });

  it('should check every field before sending a code', async () => {
    const page = await open('/reset-password');

    await type(page, 'reset-code', '12345');
    await type(page, 'reset-new-password', 'too short');
    await type(page, 'reset-again', 'something else');
    send(page);
    await harness.fixture.whenStable();

    expect(errorFor(page, 'reset-email')).toBe('Enter the email address on your account');
    expect(errorFor(page, 'reset-code')).toBe('The code is the 6 digits in the email');
    expect(errorFor(page, 'reset-new-password')).toBe('Use at least 16 characters');
    expect(errorFor(page, 'reset-again')).toBe("That isn't the same as the new password");
    http.expectNone(RESET);
  });
});
