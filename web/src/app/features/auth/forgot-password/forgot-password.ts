import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { afterNextRender, Component, inject, Injector, signal } from '@angular/core';
import { email, FieldTree, form, FormField, FormRoot, required } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { formError } from '../../../core/errors/error-interceptor';

const API = '/api/v1';

type Send = 'code' | 'link';

@Component({
  imports: [FormField, FormRoot, RouterLink],
  selector: 'app-forgot-password',
  templateUrl: './forgot-password.html',
})
export class ForgotPassword {
  private http = inject(HttpClient);
  private injector = inject(Injector);
  private document = inject(DOCUMENT);

  protected problem = signal('');
  // what was sent and where, so the page can say what to do next
  protected sent = signal<{ email: string; send: Send } | null>(null);

  private model = signal({ email: '', send: 'code' as Send });
  protected form = form(
    this.model,
    (field) => {
      required(field.email, { message: 'Enter the email address on your account' });
      email(field.email, { message: 'Enter an email address like name@example.com' });
    },
    {
      submission: {
        action: async (fields) => {
          this.problem.set('');
          const { email, send } = fields().value();
          const body = new HttpParams({ fromObject: { email, send } });
          try {
            await firstValueFrom(this.http.post(`${API}/auth/forgot-password`, body));
          } catch (err) {
            this.problem.set(formError(err as HttpErrorResponse));
            this.refocus();
            return;
          }
          this.sent.set({ email, send });
          // the form has gone, and the button with it
          this.focusSoon('forgot-heading');
        },
      },
    },
  );

  protected invalid(field: FieldTree<string>): boolean {
    const state = field();
    return state.touched() && state.invalid();
  }

  protected again(): void {
    this.sent.set(null);
    this.focusSoon('email');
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
          this.document.getElementById('send-reset')?.focus();
        }
      },
      { injector: this.injector },
    );
  }
}
