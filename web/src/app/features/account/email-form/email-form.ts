import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { afterNextRender, Component, inject, Injector, output, signal } from '@angular/core';
import {
  email,
  FieldTree,
  form,
  FormField,
  FormRoot,
  pattern,
  required,
} from '@angular/forms/signals';
import { firstValueFrom } from 'rxjs';
import { formError } from '../../../core/errors/error-interceptor';

const API = '/api/v1';

// the API emails a code to the new address, and the change happens once it comes back
@Component({
  imports: [FormField, FormRoot],
  selector: 'app-email-form',
  templateUrl: './email-form.html',
})
export class EmailForm {
  readonly changed = output<string>();

  private http = inject(HttpClient);
  private injector = inject(Injector);
  private document = inject(DOCUMENT);

  protected sentTo = signal<string | null>(null);
  protected message = signal('');
  protected problem = signal('');

  private request = signal({ email: '', password: '' });
  protected requestForm = form(
    this.request,
    (field) => {
      required(field.email, { message: 'Enter your new email address' });
      email(field.email, { message: 'Enter an email address like name@example.com' });
      required(field.password, { message: 'Enter your password' });
    },
    {
      submission: {
        action: async (fields) => {
          this.message.set('');
          this.problem.set('');
          const { email, password } = fields().value();
          const body = new HttpParams({ fromObject: { email, password } });
          try {
            await firstValueFrom(this.http.put(`${API}/auth/me/email`, body));
          } catch (err) {
            this.problem.set(formError(err as HttpErrorResponse));
            this.refocus('send-code');
            return;
          }
          fields().reset({ email: '', password: '' });
          this.sentTo.set(email);
          this.focusSoon('email-code');
        },
      },
    },
  );

  private code = signal({ code: '' });
  protected codeForm = form(
    this.code,
    (field) => {
      required(field.code, { message: 'Enter the code from the email' });
      pattern(field.code, /^\s*\d{6}\s*$/, { message: 'The code is the 6 digits in the email' });
    },
    {
      submission: {
        action: async (fields) => {
          this.problem.set('');
          const body = new HttpParams().set('code', fields.code().value().trim());
          let reply: { email: string };
          try {
            reply = await firstValueFrom(
              this.http.post<{ email: string }>(`${API}/auth/me/email/confirm`, body),
            );
          } catch (err) {
            this.problem.set(formError(err as HttpErrorResponse));
            this.refocus('confirm-code');
            return;
          }
          fields().reset({ code: '' });
          this.sentTo.set(null);
          this.message.set(`Your email address is now ${reply.email}.`);
          this.changed.emit(reply.email);
          this.focusSoon('email-heading');
        },
      },
    },
  );

  protected invalid(field: FieldTree<string>): boolean {
    const state = field();
    return state.touched() && state.invalid();
  }

  protected startAgain(): void {
    this.problem.set('');
    this.codeForm().reset({ code: '' });
    this.sentTo.set(null);
    this.focusSoon('new-email');
  }

  private focusSoon(id: string): void {
    afterNextRender(() => this.document.getElementById(id)?.focus(), {
      injector: this.injector,
    });
  }

  // the button is disabled while sending, which takes focus off it
  private refocus(id: string): void {
    afterNextRender(
      () => {
        if (this.document.activeElement === this.document.body) {
          this.document.getElementById(id)?.focus();
        }
      },
      { injector: this.injector },
    );
  }
}
