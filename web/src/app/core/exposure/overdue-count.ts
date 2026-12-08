import { httpResource } from '@angular/common/http';
import { computed, inject, Injectable } from '@angular/core';
import { ExposureRow } from '../../shared/models/exposure';
import { Page } from '../../shared/models/page';
import { Auth } from '../auth/auth';

const API = '/api/v1';

// the header's count of overdue rows; a page that changes what is overdue, such as marking a
// flaw fixed or changing a version, calls recount
@Injectable({ providedIn: 'root' })
export class OverdueCount {
  private auth = inject(Auth);

  // only the total is wanted, so ask for the smallest page, and nothing for a guest
  private overdue = httpResource<Page<ExposureRow>>(() =>
    this.auth.user()
      ? { url: `${API}/users/me/exposure`, params: { overdue: 'true', page_size: 1 } }
      : undefined,
  );

  readonly total = computed(() => (this.overdue.hasValue() ? this.overdue.value().total : 0));

  recount(): void {
    this.overdue.reload();
  }
}
