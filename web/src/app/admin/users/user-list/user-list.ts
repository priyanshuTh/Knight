import { DecimalPipe } from '@angular/common';
import { HttpErrorResponse, httpResource } from '@angular/common/http';
import { Component, computed, inject, linkedSignal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { formError } from '../../../core/errors/error-interceptor';
import { Page } from '../../../shared/models/page';
import { UserSummary } from '../../../shared/models/user';

const API = '/api/v1';

@Component({
  imports: [DecimalPipe],
  selector: 'app-user-list',
  templateUrl: './user-list.html',
})
export class UserList {
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  private query = toSignal(this.route.queryParamMap, { requireSync: true });
  private page = computed(() => Number(this.query().get('page')) || 1);

  protected users = httpResource<Page<UserSummary>>(() => ({
    url: `${API}/users`,
    params: { page: this.page() },
  }));

  // keep the last page on screen while the next loads, as the other lists do
  protected shown = linkedSignal({
    source: this.users.snapshot,
    computation: (snapshot, previous): Page<UserSummary> | undefined => {
      if (snapshot.status === 'loading') {
        return previous?.value;
      }
      return snapshot.status === 'error' ? undefined : snapshot.value;
    },
  });

  protected problem = computed(() => {
    const err = this.users.error();
    return err instanceof HttpErrorResponse ? formError(err) : '';
  });

  protected goTo(page: number): void {
    this.router.navigate([], { relativeTo: this.route, queryParams: { page } });
  }
}
