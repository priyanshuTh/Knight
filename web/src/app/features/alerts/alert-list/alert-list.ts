import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import { afterNextRender, Component, inject, Injector, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AlertCount } from '../../../core/alerts/alert-count';
import { formError } from '../../../core/errors/error-interceptor';
import { EmptyState } from '../../../shared/empty-state/empty-state';
import { ErrorState } from '../../../shared/error-state/error-state';
import { Loader } from '../../../shared/loader/loader';
import { Alert } from '../../../shared/models/alert';
import { Page } from '../../../shared/models/page';

const API = '/api/v1';
// the API's largest page; nobody keeps that many without dismissing some
const SHOWN = 100;

const STATUS_WORDS: Record<Alert['version_status'], string> = {
  affected: 'Affected',
  unknown: 'Not sure',
};

@Component({
  imports: [EmptyState, ErrorState, Loader, RouterLink],
  selector: 'app-alert-list',
  templateUrl: './alert-list.html',
})
export class AlertList {
  private http = inject(HttpClient);
  private alertCount = inject(AlertCount);
  private injector = inject(Injector);
  private document = inject(DOCUMENT);

  protected statusWords = STATUS_WORDS;
  protected alerts = httpResource<Page<Alert>>(() => ({
    url: `${API}/users/me/alerts`,
    params: { page_size: SHOWN },
  }));
  protected message = signal('');
  protected problem = signal('');
  protected confirming = signal(false);
  protected clearing = signal(false);

  protected async dismiss(alert: Alert): Promise<void> {
    this.problem.set('');
    try {
      await firstValueFrom(
        this.http.delete(`${API}/users/me/alerts/${encodeURIComponent(alert._id)}`),
      );
    } catch (err) {
      this.problem.set(formError(err as HttpErrorResponse));
      return;
    }
    this.message.set(`Dismissed the alert for ${alert.cve_id}.`);
    this.changed();
  }

  protected askToClear(): void {
    this.problem.set('');
    this.confirming.set(true);
    this.focusSoon('confirm-clear');
  }

  protected keep(): void {
    this.confirming.set(false);
    this.focusSoon('clear-all');
  }

  protected async clear(): Promise<void> {
    this.clearing.set(true);
    try {
      await firstValueFrom(this.http.delete(`${API}/users/me/alerts`));
    } catch (err) {
      this.problem.set(formError(err as HttpErrorResponse));
      // the button was disabled while sending, which takes focus off it
      this.focusSoon('confirm-clear');
      return;
    } finally {
      this.clearing.set(false);
    }
    this.confirming.set(false);
    this.message.set('Cleared all your alerts.');
    this.changed();
  }

  // the button that was pressed has gone, so focus the heading
  private changed(): void {
    this.alerts.reload();
    this.alertCount.recount();
    this.focusSoon('alerts-heading');
  }

  private focusSoon(id: string): void {
    afterNextRender(() => this.document.getElementById(id)?.focus(), {
      injector: this.injector,
    });
  }
}
