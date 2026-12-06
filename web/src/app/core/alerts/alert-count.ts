import { httpResource } from '@angular/common/http';
import { computed, inject, Injectable } from '@angular/core';
import { Alert } from '../../shared/models/alert';
import { Page } from '../../shared/models/page';
import { Auth } from '../auth/auth';

const API = '/api/v1';

// alerts have no read flag, so the header counts the ones not yet dismissed
@Injectable({ providedIn: 'root' })
export class AlertCount {
  private auth = inject(Auth);

  // only the total is wanted, so ask for the smallest page, and nothing for a guest
  private latest = httpResource<Page<Alert>>(() =>
    this.auth.user() ? { url: `${API}/users/me/alerts`, params: { page_size: 1 } } : undefined,
  );

  readonly total = computed(() => (this.latest.hasValue() ? this.latest.value().total : 0));

  recount(): void {
    this.latest.reload();
  }
}
