import { HttpParams, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Auth } from '../../../core/auth/auth';
import { PasswordForm } from './password-form';

describe('PasswordForm', () => {
  let fixture: ComponentFixture<PasswordForm>;
  let http: HttpTestingController;
  let page: HTMLElement;
  const PASSWORD = '/api/v1/auth/me/password';
  const CURRENT = 'the-old-long-password';
  const NEXT = 'four random words here';

  beforeEach(async () => {
    sessionStorage.clear();
    await TestBed.configureTestingModule({
      imports: [PasswordForm],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PasswordForm);
    page = fixture.nativeElement;
    await fixture.whenStable();
  });

  afterEach(() => http.verify());

  async function type(id: string, text: string): Promise<void> {
    const input = page.querySelector<HTMLInputElement>(`#${id}`)!;
    input.value = text;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    await fixture.whenStable();
  }

  async function fill(current: string, next: string, again = next): Promise<void> {
    await type('current-password', current);
    await type('new-password', next);
    await type('new-password-again', again);
  }

  function button(): HTMLButtonElement {
    return page.querySelector<HTMLButtonElement>('#change-password')!;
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

  function errorFor(id: string): string {
    return page.querySelector(`#${id}-error`)!.textContent!.trim();
  }

  it('should say what each empty field needs and send nothing', async () => {
    send();
    await fixture.whenStable();

    expect(errorFor('current-password')).toBe('Enter your current password');
    expect(errorFor('new-password')).toBe('Enter a new password');
    expect(errorFor('new-password-again')).toBe('Enter the new password again');
    expect(page.querySelector('#current-password')?.getAttribute('aria-invalid')).toBe('true');
    http.expectNone(PASSWORD);
  });

  it('should ask for at least 16 characters, counting an emoji as one', async () => {
    await fill(CURRENT, '🔒'.repeat(15));
    expect(errorFor('new-password')).toBe('Use at least 16 characters');

    await fill(CURRENT, '🔒'.repeat(16));
    expect(errorFor('new-password')).toBe('');
  });

  it('should refuse a password over 72 bytes', async () => {
    // é is 2 bytes, so 37 of them are 74 bytes but only 37 characters
    await fill(CURRENT, 'é'.repeat(37));
    expect(errorFor('new-password')).toBe('That password is too long');

    await fill(CURRENT, 'é'.repeat(36));
    expect(errorFor('new-password')).toBe('');
  });

  it('should ask for the same new password twice', async () => {
    await fill(CURRENT, NEXT, 'four random words her');
    send();
    await fixture.whenStable();

    expect(errorFor('new-password-again')).toBe("That isn't the same as the new password");
    http.expectNone(PASSWORD);
  });

  it('should change the password, keep the new tokens and clear the form', async () => {
    await fill(CURRENT, NEXT);
    send();
    expect(button().textContent?.trim()).toBe('Changing…');
    expect(button().disabled).toBe(true);
    expect(button().classList).toContain('sending');

    const request = http.expectOne(PASSWORD);
    const body = request.request.body as HttpParams;
    expect(body.get('current_password')).toBe(CURRENT);
    expect(body.get('new_password')).toBe(NEXT);
    request.flush({ token: 'new-access', refresh_token: 'new-refresh', message: 'changed' });
    await settle();

    expect(TestBed.inject(Auth).token()).toBe('new-access');
    expect(page.querySelector('[role="status"]')?.textContent).toContain('Password changed.');
    expect(page.querySelector<HTMLInputElement>('#current-password')!.value).toBe('');
    expect(page.querySelector<HTMLInputElement>('#new-password')!.value).toBe('');
    expect(page.querySelector('.is-invalid')).toBeNull();
  });

  it('should show why the API refused and keep what was typed', async () => {
    await fill('not-my-password-at-all', NEXT);
    button().focus();
    send();
    // a browser takes focus off a button once it is disabled
    button().blur();
    http
      .expectOne(PASSWORD)
      .flush({ error: 'your current password is wrong' }, { status: 403, statusText: 'Forbidden' });
    await settle();

    expect(page.querySelector('[role="alert"]')?.textContent).toContain(
      'your current password is wrong',
    );
    expect(page.querySelector<HTMLInputElement>('#new-password')!.value).toBe(NEXT);
    expect(page.querySelector('[role="status"]')?.textContent?.trim()).toBe('');
    expect(document.activeElement?.id).toBe('change-password');
  });
});
