import { DOCUMENT, Location } from '@angular/common';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { afterNextRender, Component, inject, Injector, signal } from '@angular/core';
import {
  email,
  FieldTree,
  form,
  FormField,
  FormRoot,
  pattern,
  required,
} from '@angular/forms/signals';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { newPassword, sameAs } from '../../../core/auth/password-rules';
import { formError } from '../../../core/errors/error-interceptor';

const API = '/api/v1';

// opened from a reset link, which carries a token after the #, or with the emailed code
@Component({
  imports: [FormField, FormRoot, RouterLink],
  selector: 'app-reset-password',
  templateUrl: './reset-password.html',
})
export class ResetPassword {
  private http = inject(HttpClient);
  private injector = inject(Injector);
  private document = inject(DOCUMENT);

  private token = new URLSearchParams(inject(ActivatedRoute).snapshot.fragment ?? '').get('token');
  protected byLink = this.token !== null;
  protected done = signal(false);
  protected problem = signal('');

  // the forgot password page passes the address on, so it needn't be typed twice
  private givenEmail = inject(Router).currentNavigation()?.extras.state?.['email'];

  private model = signal({
    email: typeof this.givenEmail === 'string' ? this.givenEmail : '',
    code: '',
    password: '',
    again: '',
  });
  protected form = form(
    this.model,
    (field) => {
      const byCode = () => !this.byLink;
      required(field.email, { message: 'Enter the email address on your account', when: byCode });
      email(field.email, { message: 'Enter an email address like name@example.com', when: byCode });
      required(field.code, { message: 'Enter the code from the email', when: byCode });
      pattern(field.code, /^\s*\d{6}\s*$/, {
        message: 'The code is the 6 digits in the email',
        when: byCode,
      });
      newPassword(field.password);
      sameAs(field.again, field.password);
    },
    {
      submission: {
        action: async (fields) => {
          this.problem.set('');
          const { email, code, password } = fields().value();
          const sent: Record<string, string> = this.token
            ? { token: this.token, password }
            : { email, code: code.trim(), password };
          try {
            await firstValueFrom(
              this.http.post(`${API}/auth/reset-password`, new HttpParams({ fromObject: sent })),
            );
          } catch (err) {
            this.problem.set(formError(err as HttpErrorResponse));
            this.refocus();
            return;
          }
          this.done.set(true);
          // the form has gone, and the button with it
          this.focusSoon('reset-heading');
        },
      },
    },
  );

  constructor() {
    if (this.byLink) {
      // so the secret isn't left in the address bar or the history
      inject(Location).replaceState('/reset-password');
    }
  }

  protected invalid(field: FieldTree<string>): boolean {
    const state = field();
    return state.touched() && state.invalid();
  }

  private focusSoon(id: string): void {
    afterNextRender(() => this.document.getElementById(id)?.focus(), {
      injector: this.injector,
    });
  }

  // the button is disabled while sending, which takes focus off it
  private refocus(): void {
    afterNextRender(
      () => {
        if (this.document.activeElement === this.document.body) {
          this.document.getElementById('reset-password')?.focus();
        }
      },
      { injector: this.injector },
    );
  }
}
