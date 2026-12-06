import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, Injector, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Auth } from '../../../core/auth/auth';
import { formError } from '../../../core/errors/error-interceptor';
import { rememberFocus } from '../../../core/focus/remember-focus';

@Component({
  imports: [ReactiveFormsModule, RouterLink],
  selector: 'app-login',
  templateUrl: './login.html',
})
export class Login {
  private auth = inject(Auth);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private injector = inject(Injector);

  protected form = inject(FormBuilder).nonNullable.group({
    username: ['', Validators.required],
    password: ['', Validators.required],
  });
  protected sending = signal(false);
  protected locked = signal(false);
  protected error = signal('');

  protected invalid(name: 'username' | 'password'): boolean {
    const control = this.form.controls[name];
    return control.invalid && control.touched;
  }

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { username, password } = this.form.getRawValue();
    const giveFocusBack = rememberFocus(this.injector);
    this.sending.set(true);
    this.error.set('');
    this.auth.login(username, password).subscribe({
      next: () => {
        const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl') ?? '/';
        this.router.navigateByUrl(returnUrl);
      },
      error: (err: HttpErrorResponse) => {
        this.sending.set(false);
        this.error.set(formError(err));
        giveFocusBack();
        if (err.status === 429) {
          this.lockFor(Number(err.headers.get('Retry-After')) || 60);
        }
      },
    });
  }

  private lockFor(seconds: number): void {
    this.locked.set(true);
    setTimeout(() => this.locked.set(false), seconds * 1000);
  }
}
