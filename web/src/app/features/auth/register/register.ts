import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, Injector, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, ValidatorFn, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Auth } from '../../../core/auth/auth';
import { formError } from '../../../core/errors/error-interceptor';
import { rememberFocus } from '../../../core/focus/remember-focus';

// bcrypt ignores anything past 72 bytes, so the API counts bytes, not characters
function maxBytes(limit: number): ValidatorFn {
  return (control) =>
    new TextEncoder().encode(control.value).length > limit ? { maxBytes: limit } : null;
}

@Component({
  imports: [ReactiveFormsModule, RouterLink],
  selector: 'app-register',
  templateUrl: './register.html',
})
export class Register {
  private auth = inject(Auth);
  private router = inject(Router);
  private injector = inject(Injector);

  protected form = inject(FormBuilder).nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(100)]],
    username: ['', [Validators.required, Validators.pattern('[A-Za-z0-9_]{3,30}')]],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(16), maxBytes(72)]],
  });
  protected sending = signal(false);
  protected error = signal('');

  protected invalid(name: 'name' | 'username' | 'email' | 'password'): boolean {
    const control = this.form.controls[name];
    return control.invalid && control.touched;
  }

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const giveFocusBack = rememberFocus(this.injector);
    this.sending.set(true);
    this.error.set('');
    this.auth.register(this.form.getRawValue()).subscribe({
      next: () => this.router.navigateByUrl('/'),
      error: (err: HttpErrorResponse) => {
        this.sending.set(false);
        this.error.set(formError(err));
        giveFocusBack();
      },
    });
  }
}
