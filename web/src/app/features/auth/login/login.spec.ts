import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { Auth } from '../../../core/auth/auth';
import { Login } from './login';

describe('Login', () => {
  let fixture: ComponentFixture<Login>;
  let page: HTMLElement;
  const auth = { login: vi.fn() };

  beforeEach(async () => {
    auth.login.mockReset();
    await TestBed.configureTestingModule({
      imports: [Login],
      providers: [provideRouter([]), { provide: Auth, useValue: auth }],
    }).compileComponents();

    fixture = TestBed.createComponent(Login);
    page = fixture.nativeElement;
    await fixture.whenStable();
  });

  async function logIn(username: string, password: string) {
    const input = (id: string) => page.querySelector<HTMLInputElement>(`#${id}`)!;
    input('username').value = username;
    input('username').dispatchEvent(new Event('input'));
    input('password').value = password;
    input('password').dispatchEvent(new Event('input'));
    page.querySelector('form')!.dispatchEvent(new Event('submit'));
    // a browser takes focus off a button once it's disabled
    page.querySelector('button')!.blur();
    await fixture.whenStable();
  }

  it('should ask for both boxes instead of sending an empty form', async () => {
    page.querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();

    expect(auth.login).not.toHaveBeenCalled();
    expect(page.querySelectorAll('.is-invalid')).toHaveLength(2);
  });

  it('should go back to the page that asked for a login', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/?returnUrl=%2Fmy%2Fsoftware');
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    auth.login.mockReturnValue(of({}));
    await logIn('aoife', 'a-long-enough-password');

    expect(auth.login).toHaveBeenCalledWith('aoife', 'a-long-enough-password');
    expect(navigate).toHaveBeenCalledWith('/my/software');
  });

  it('should go to the home page when no page asked for the login', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    auth.login.mockReturnValue(of({}));
    await logIn('aoife', 'a-long-enough-password');

    expect(navigate).toHaveBeenCalledWith('/');
  });

  it('should offer a way in for a forgotten password', () => {
    const link = page.querySelector('a[href="/forgot-password"]');
    expect(link?.textContent).toBe('Forgot your password?');
  });

  it('should show the API message when the password is wrong', async () => {
    page.querySelector('button')!.focus();
    auth.login.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({ status: 401, error: { error: 'wrong username or password' } }),
      ),
    );
    await logIn('aoife', 'not-the-password');

    expect(page.querySelector('[role="alert"]')?.textContent).toContain(
      'wrong username or password',
    );
    expect(page.querySelector('button')?.disabled).toBe(false);
    expect(document.activeElement).toBe(page.querySelector('button'));
  });

  it('should keep the button disabled while locked out', async () => {
    auth.login.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 429,
            error: { error: 'too many failed logins, try again in 15 minutes' },
            headers: new HttpHeaders({ 'Retry-After': '900' }),
          }),
      ),
    );
    await logIn('aoife', 'not-the-password');

    expect(page.querySelector('[role="alert"]')?.textContent).toContain('try again in 15 minutes');
    expect(page.querySelector('button')?.disabled).toBe(true);
    // locked isn't sending, so no spinner
    expect(page.querySelector('button')?.classList).not.toContain('sending');
  });

  it('should show the button busy while it logs in', async () => {
    auth.login.mockReturnValue(new Subject());
    await logIn('aoife', 'a-long-enough-password');

    const button = page.querySelector('button')!;
    expect(button.textContent?.trim()).toBe('Logging in…');
    expect(button.classList).toContain('sending');
  });

  it('should leave a server fault to the error banner', async () => {
    auth.login.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 503,
            error: { error: 'the database is not available, try again later' },
          }),
      ),
    );
    await logIn('aoife', 'not-the-password');

    expect(page.querySelector('[role="alert"]')).toBeNull();
    expect(page.querySelector('button')?.disabled).toBe(false);
  });
});
