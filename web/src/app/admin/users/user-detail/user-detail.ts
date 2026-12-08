import { HttpErrorResponse, httpResource } from '@angular/common/http';
import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formError } from '../../../core/errors/error-interceptor';
import { ErrorState } from '../../../shared/error-state/error-state';
import { Loader } from '../../../shared/loader/loader';
import { IMPORTANCE_WORDS } from '../../../shared/models/asset';
import { UserRecord } from '../../../shared/models/user';

const API = '/api/v1';

@Component({
  imports: [ErrorState, Loader, RouterLink],
  selector: 'app-user-detail',
  templateUrl: './user-detail.html',
})
export class UserDetail {
  // from :userId in the address
  readonly userId = input.required<string>();

  protected importanceWords = IMPORTANCE_WORDS;
  protected user = httpResource<UserRecord>(
    () => `${API}/users/${encodeURIComponent(this.userId())}`,
  );

  protected problem = computed(() => {
    const err = this.user.error();
    return err instanceof HttpErrorResponse ? formError(err) : '';
  });
}
