import { HttpParams, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { ForgotPassword } from './forgot-password';

describe('ForgotPassword', () => {
  let fixture: ComponentFixture<ForgotPassword>;
  let http: HttpTestingController;
  let page: HTMLElement;
  const FORGOT = '/api/v1/auth/forgot-password';
  const EMAIL = 'aoife@knight.test';

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ForgotPassword],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'reset-password', children: [] }]),
      ],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ForgotPassword);
    page = fixture.nativeElement;
    await fixture.whenStable();
  });

  afterEach(() => http.verify());

  async function typeEmail(text: string): Promise<void> {
    const input = page.querySelector<HTMLInputElement>('#email')!;
    input.value = text;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    await fixture.whenStable();
  }

  function button(): HTMLButtonElement {
    return page.querySelector<HTMLButtonElement>('#send-reset')!;
  }

  function send(): void {
    button().click();
    // a browser draws the sending form before any reply can come
    fixture.detectChanges();
  }

  // the reply is handled a few steps after it lands, so let those run, then wait
  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }

  function accepted(): void {
    http.expectOne(FORGOT).flush({ message: 'sent' }, { status: 202, statusText: 'Accepted' });
  }

  it('should ask for the email and send nothing without it', async () => {
    send();
    await fixture.whenStable();

    expect(page.querySelector('#email-error')?.textContent?.trim()).toBe(
      'Enter the email address on your account',
    );
    http.expectNone(FORGOT);
  });

  it('should send a code by default and lead on to entering it', async () => {
    await typeEmail(EMAIL);
    expect(page.querySelector<HTMLInputElement>('#send-code')!.checked).toBe(true);
    send();
    expect(button().textContent?.trim()).toBe('Sending…');
    expect(button().classList).toContain('sending');

    const request = http.expectOne(FORGOT);
    expect(request.request.method).toBe('POST');
    const body = request.request.body as HttpParams;
    expect(body.get('email')).toBe(EMAIL);
    expect(body.get('send')).toBe('code');
    request.flush({ message: 'sent' }, { status: 202, statusText: 'Accepted' });
    await settle();

    expect(page.querySelector('[role="status"]')?.textContent?.replace(/\s+/g, ' ')).toContain(
      `If ${EMAIL} has a Knight account, a reset code is on its way to it.`,
    );
    expect(page.querySelector('form')).toBeNull();
    const next = page.querySelector('a[href="/reset-password"]');
    expect(next?.textContent?.trim()).toBe('Enter the code');
    expect(document.activeElement?.id).toBe('forgot-heading');
  });

  it('should pass the email on to the reset page, not in the address', async () => {
    await typeEmail(EMAIL);
    send();
    accepted();
    await settle();

    page.querySelector<HTMLAnchorElement>('a[href="/reset-password"]')!.click();
    await fixture.whenStable();

    const router = TestBed.inject(Router);
    expect(router.url).toBe('/reset-password');
    expect(router.lastSuccessfulNavigation()?.extras.state).toEqual({ email: EMAIL });
  });

  it('should send a link when asked to', async () => {
    await typeEmail(EMAIL);
    page.querySelector<HTMLInputElement>('#send-link')!.click();
    await fixture.whenStable();
    send();

    const request = http.expectOne(FORGOT);
    expect((request.request.body as HttpParams).get('send')).toBe('link');
    request.flush({ message: 'sent' }, { status: 202, statusText: 'Accepted' });
    await settle();

    expect(page.textContent).toContain('a reset link is on its way');
    expect(page.textContent).toContain('Open the link in the email');
    expect(page.querySelector('a[href="/reset-password"]')).toBeNull();
  });

  it('should show why the API refused', async () => {
    await typeEmail(EMAIL);
    button().focus();
    send();
    // a browser takes focus off a button once it is disabled
    button().blur();
    http
      .expectOne(FORGOT)
      .flush({ error: 'too many requests' }, { status: 429, statusText: 'Too Many Requests' });
    await settle();

    expect(page.querySelector('[role="alert"]')?.textContent).toContain('too many requests');
    expect(page.querySelector('form')).not.toBeNull();
    expect(document.activeElement?.id).toBe('send-reset');
  });

  it('should let the user send another', async () => {
    await typeEmail(EMAIL);
    send();
    accepted();
    await settle();

    const buttons = [...page.querySelectorAll('button')];
    buttons.find((each) => each.textContent?.trim() === 'Send another')!.click();
    await fixture.whenStable();

    expect(page.querySelector<HTMLInputElement>('#email')!.value).toBe(EMAIL);
    expect(page.querySelector('[role="status"]')?.textContent?.trim()).toBe('');
    expect(document.activeElement?.id).toBe('email');
  });
});
