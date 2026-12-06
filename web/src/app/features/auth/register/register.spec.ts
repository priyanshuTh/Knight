import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { Auth } from '../../../core/auth/auth';
import { Register } from './register';

describe('Register', () => {
  let fixture: ComponentFixture<Register>;
  let page: HTMLElement;
  let register: ReturnType<typeof vi.fn>;

  const account = {
    name: 'Aoife',
    username: 'aoife',
    email: 'aoife@example.com',
    password: 'a-long-enough-password',
  };

  beforeEach(async () => {
    register = vi.fn();
    await TestBed.configureTestingModule({
      imports: [Register],
      providers: [provideRouter([]), { provide: Auth, useValue: { register } }],
    }).compileComponents();

    fixture = TestBed.createComponent(Register);
    page = fixture.nativeElement;
    await fixture.whenStable();
  });

  async function submit(values: Record<string, string>) {
    for (const [id, value] of Object.entries(values)) {
      const input = page.querySelector<HTMLInputElement>(`#${id}`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    page.querySelector('form')!.dispatchEvent(new Event('submit'));
    // a browser takes focus off a button once it's disabled
    page.querySelector('button')!.blur();
    await fixture.whenStable();
  }

  it('should not send a password shorter than 16 characters', async () => {
    await submit({ ...account, password: 'too-short' });

    expect(register).not.toHaveBeenCalled();
    expect(page.querySelector('#password')?.classList.contains('is-invalid')).toBe(true);
  });

  it('should show the API message when the username is taken', async () => {
    page.querySelector('button')!.focus();
    register.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: { error: 'that username is already registered' },
          }),
      ),
    );
    await submit(account);

    expect(page.querySelector('[role="alert"]')?.textContent).toContain(
      'that username is already registered',
    );
    expect(document.activeElement).toBe(page.querySelector('button'));
  });

  it('should log the new user in and go home', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    register.mockReturnValue(of({ username: 'aoife' }));
    await submit(account);

    expect(register).toHaveBeenCalledWith(account);
    expect(navigate).toHaveBeenCalledWith('/');
  });
});
