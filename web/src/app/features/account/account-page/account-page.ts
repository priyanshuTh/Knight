import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpErrorResponse, HttpParams, httpResource } from '@angular/common/http';
import { afterNextRender, Component, inject, Injector, linkedSignal, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { formError } from '../../../core/errors/error-interceptor';
import { ErrorState } from '../../../shared/error-state/error-state';
import { Loader } from '../../../shared/loader/loader';
import { UserRecord } from '../../../shared/models/user';
import { EmailForm } from '../email-form/email-form';
import { PasswordForm } from '../password-form/password-form';

const API = '/api/v1';

@Component({
  imports: [EmailForm, ErrorState, Loader, PasswordForm, RouterLink],
  selector: 'app-account-page',
  templateUrl: './account-page.html',
})
export class AccountPage {
  private http = inject(HttpClient);
  private injector = inject(Injector);
  private document = inject(DOCUMENT);

  protected account = httpResource<UserRecord>(() => `${API}/auth/me`);
  protected emailAlerts = linkedSignal(
    () => this.account.hasValue() && this.account.value().email_alerts !== false,
  );
  protected savingAlerts = signal(false);
  protected alertsMessage = signal('');
  protected alertsProblem = signal('');

  protected async setEmailAlerts(on: boolean): Promise<void> {
    this.alertsMessage.set('');
    this.alertsProblem.set('');
    this.emailAlerts.set(on);
    this.savingAlerts.set(true);
    const body = new HttpParams().set('email_alerts', on);
    try {
      await firstValueFrom(this.http.patch(`${API}/auth/me`, body));
    } catch (err) {
      this.emailAlerts.set(!on);
      this.alertsProblem.set(formError(err as HttpErrorResponse));
      return;
    } finally {
      this.savingAlerts.set(false);
      this.focusSoon('email-alerts');
    }
    this.alertsMessage.set(on ? 'Alert emails are on.' : 'Alert emails are off.');
  }

  // the switch is disabled while saving, which takes focus off it
  private focusSoon(id: string): void {
    afterNextRender(() => this.document.getElementById(id)?.focus(), {
      injector: this.injector,
    });
  }
}
