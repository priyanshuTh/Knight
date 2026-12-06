import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { afterNextRender, Component, inject, Injector, signal } from '@angular/core';
import { FieldTree, form, FormField, FormRoot, required } from '@angular/forms/signals';
import { firstValueFrom } from 'rxjs';
import { Auth } from '../../../core/auth/auth';
import { newPassword, sameAs } from '../../../core/auth/password-rules';
import { formError } from '../../../core/errors/error-interceptor';

const BLANK = { current: '', next: '', again: '' };

@Component({
  imports: [FormField, FormRoot],
  selector: 'app-password-form',
  templateUrl: './password-form.html',
})
export class PasswordForm {
  private auth = inject(Auth);
  private injector = inject(Injector);
  private document = inject(DOCUMENT);

  protected message = signal('');
  protected problem = signal('');

  private model = signal({ ...BLANK });
  protected form = form(
    this.model,
    (field) => {
      required(field.current, { message: 'Enter your current password' });
      newPassword(field.next);
      sameAs(field.again, field.next);
    },
    {
      submission: {
        action: async (fields) => {
          this.message.set('');
          this.problem.set('');
          const { current, next } = fields().value();
          try {
            await firstValueFrom(this.auth.changePassword(current, next));
          } catch (err) {
            this.problem.set(formError(err as HttpErrorResponse));
            return;
          } finally {
            this.refocus();
          }
          fields().reset({ ...BLANK });
          this.message.set('Password changed.');
        },
      },
    },
  );

  protected invalid(field: FieldTree<string>): boolean {
    const state = field();
    return state.touched() && state.invalid();
  }

  // the button is disabled while sending, which takes focus off it
  private refocus(): void {
    afterNextRender(
      () => {
        if (this.document.activeElement === this.document.body) {
          this.document.getElementById('change-password')?.focus();
        }
      },
      { injector: this.injector },
    );
  }
}
